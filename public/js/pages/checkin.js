import { checkin, listEvents } from '../api.js';
import { renderNav } from '../session.js';
import { clear, el, errorBox, formatDate } from '../ui.js';
import { requirePageRole, showLoadError } from './guard.js';

const root = document.getElementById('checkin-root');

async function load() {
  root.setAttribute('aria-busy', 'true');
  try {
    await requirePageRole('staff');
    const { events } = await listEvents();
    if (events.length === 0) {
      clear(root).append(errorBox('There are no published events to check tickets into.'));
      return;
    }

    const eventSelect = el('select', { id: 'event', name: 'eventId', required: true }, [
      el('option', { value: '', disabled: true, selected: true }, 'Choose an event'),
      ...events.map((event) => el(
        'option',
        { value: event.id },
        `${event.title} · ${event.city} · ${formatDate(event.startsAt)}`,
      )),
    ]);
    const code = el('input', { id: 'ticket-code', name: 'code', type: 'text', required: true, autocomplete: 'off' });
    const status = el('div', { class: 'status-area', 'aria-live': 'polite' });
    const scannerStatus = el('div', { class: 'status-area', 'aria-live': 'polite' });
    const video = el('video', {
      class: 'scanner-video',
      autoplay: true,
      muted: true,
      playsinline: true,
      'aria-label': 'Camera view for scanning a ticket QR code',
    });
    video.hidden = true;
    const startScanButton = el('button', { type: 'button', class: 'button button-secondary' }, 'Scan QR code');
    const stopScanButton = el('button', { type: 'button', class: 'button button-secondary', disabled: true }, 'Stop camera');
    const checkinButton = el('button', { type: 'submit', class: 'button' }, 'Check in ticket');
    let cameraStream;
    let scanFrameId;
    let scanning = false;

    function stopScanner() {
      scanning = false;
      if (scanFrameId !== undefined) cancelAnimationFrame(scanFrameId);
      scanFrameId = undefined;
      for (const track of cameraStream?.getTracks() ?? []) track.stop();
      cameraStream = undefined;
      video.srcObject = null;
      video.hidden = true;
      startScanButton.disabled = false;
      stopScanButton.disabled = true;
    }

    async function startScanner() {
      clear(scannerStatus);
      if (!globalThis.BarcodeDetector) {
        scannerStatus.append(el('p', {}, 'QR scanning is not supported in this browser. Enter the ticket code manually.'));
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        scannerStatus.append(el('p', {}, 'Camera access is unavailable. Enter the ticket code manually.'));
        return;
      }

      let detector;
      try {
        detector = new globalThis.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        scannerStatus.append(el('p', {}, 'QR scanning is not supported in this browser. Enter the ticket code manually.'));
        return;
      }

      startScanButton.disabled = true;
      try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        video.srcObject = cameraStream;
        video.hidden = false;
        await video.play();
        scanning = true;
        stopScanButton.disabled = false;

        const scanFrame = async () => {
          if (!scanning) return;
          try {
            if (video.readyState >= 2) {
              const [result] = await detector.detect(video);
              if (result?.rawValue) {
                code.value = result.rawValue;
                stopScanner();
                scannerStatus.textContent = 'QR code captured. Confirm the event, then check in the ticket.';
                code.focus();
                return;
              }
            }
          } catch {
            stopScanner();
            scannerStatus.append(errorBox('Could not read a QR code. You can enter the ticket code manually.'));
            return;
          }
          if (scanning) scanFrameId = requestAnimationFrame(scanFrame);
        };

        scanFrameId = requestAnimationFrame(scanFrame);
      } catch (caught) {
        stopScanner();
        scannerStatus.append(errorBox(`Could not start the camera. ${caught.message}`));
      }
    }

    const form = el('form', { class: 'panel', novalidate: true }, [
      el('div', { class: 'field' }, [
        el('label', { for: 'event' }, 'Event'),
        eventSelect,
      ]),
      el('div', { class: 'field' }, [
        el('p', { class: 'hint' }, 'Scan a QR code or enter its ticket code.'),
        el('div', { class: 'filter-actions' }, [startScanButton, stopScanButton]),
        video,
        scannerStatus,
      ]),
      el('div', { class: 'field' }, [
        el('label', { for: 'ticket-code' }, 'Ticket code'),
        code,
      ]),
      checkinButton,
      status,
    ]);

    startScanButton.addEventListener('click', startScanner);
    stopScanButton.addEventListener('click', stopScanner);
    window.addEventListener('pagehide', stopScanner, { once: true });

    form.addEventListener('submit', async (submitEvent) => {
      submitEvent.preventDefault();
      clear(status);
      if (!eventSelect.value) {
        status.append(errorBox('Choose an event.'));
        eventSelect.focus();
        return;
      }
      if (!code.value.trim()) {
        status.append(errorBox('Scan a QR code or enter a ticket code.'));
        code.focus();
        return;
      }

      stopScanner();
      checkinButton.disabled = true;
      try {
        const result = await checkin(eventSelect.value, code.value.trim());
        status.append(el('div', { class: 'message', role: 'status' },
          `Checked in at ${result.checkedAt} (${result.reference})`));
        code.value = '';
        code.focus();
      } catch (caught) {
        status.append(errorBox(caught.message));
      } finally {
        checkinButton.disabled = false;
      }
    });

    clear(root).append(form);
  } catch (caught) {
    showLoadError(root, caught, 'checkin.html', load);
  } finally {
    root.setAttribute('aria-busy', 'false');
  }
}

renderNav();
await load();
