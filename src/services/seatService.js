export function createSeatService({ repository, clock = { now: () => new Date() }, waitlistService } = {}) {
  let waitlists = waitlistService;

  return {
    setWaitlistService(service) {
      waitlists = service;
    },
    async releaseSeats(tierId, quantity) {
      if (!await repository.releaseSeats(tierId, quantity)) return false;
      if (waitlists) await waitlists.offerNext(tierId);
      return true;
    },
  };
}
