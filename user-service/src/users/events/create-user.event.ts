export class UserCreatedEvent {
  constructor(
    public readonly name: string,
    public readonly id: string,
  ) {}
}
