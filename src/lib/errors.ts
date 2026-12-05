export class AppError extends Error {
  constructor(
    message: string,
    readonly status = 500,
    readonly details: string[] = [],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details: string[] = []) {
    super(message, 400, details);
  }
}
