
export class AppError extends Error {
    constructor(
        message,
        {
            code = 'APP_ERROR',
            userMessage = message,
            cause
        } = {}
    ) {
        super(message, { cause });

        this.name = this.constructor.name;
        this.code = code;
        this.userMessage = userMessage;
    }
}

export class ValidationError extends AppError {
    constructor(message) {
        super(message, {
            code: 'VALIDATION_ERROR'
        });
    }
}

export class PermissionError extends AppError {
    constructor(
        message = "You don't have permission to do that."
    ) {
        super(message, {
            code: 'PERMISSION_DENIED'
        });
    }
}

export class NotFoundError extends AppError {
    constructor(
        message = "We couldn't find what you're looking for."
    ) {
        super(message, {
            code: 'NOT_FOUND'
        });
    }
}

export class ConflictError extends AppError {
    constructor(
        message = 'This item has already been changed.'
    ) {
        super(message, {
            code: 'CONFLICT'
        });
    }
}

export class DatabaseError extends AppError {
    constructor(message, cause) {
        super(message, {
            code: 'DATABASE_ERROR',
            userMessage:
                "We couldn't save your changes right now. Please try again shortly.",
            cause
        });
    }
}

export function getUserMessage(error) {
    if (error instanceof AppError) {
        return error.userMessage;
    }

    return "Something went wrong on our end. Please try again shortly.";
}
