export class DiscoveryError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
