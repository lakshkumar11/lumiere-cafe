export class ApiError extends Error {
    constructor (statusCode, message, code='Error') {
        super(message)
        this.statusCode = statusCode,
        this.code = code

        // This flags the error as "Operational" (expected) rather than a server crash
        this.isOperational = true; 

        // Captures the exact file and line number where the error occurred
        Error.captureStackTrace(this, this.constructor);
    }
    
}