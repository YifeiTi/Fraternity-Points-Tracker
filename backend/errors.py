import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

logger = logging.getLogger(__name__)


class APIError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def error_response(status: int, code: str, message: str, headers=None):
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}}, headers=headers)


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(APIError)
    async def application_error(request: Request, exc: APIError):
        headers = {"WWW-Authenticate": "Bearer"} if exc.status == 401 else None
        return error_response(exc.status, exc.code, exc.message, headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        # Never reflect submitted tokens, passwords, or arbitrary request data.
        return error_response(400, "INVALID_REQUEST", "Request does not match the API contract")

    @app.exception_handler(NotImplementedError)
    async def unfinished_operation(request: Request, exc: NotImplementedError):
        return error_response(501, "NOT_IMPLEMENTED", "This operation awaits backend integration")

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        descriptions = {
            400: ("INVALID_REQUEST", "Invalid request"), 401: ("UNAUTHORIZED", "Authentication required"),
            403: ("FORBIDDEN", "Access denied"), 404: ("NOT_FOUND", "Resource not found"),
            405: ("METHOD_NOT_ALLOWED", "Method not allowed"), 409: ("CONFLICT", "Request conflicts with current state"),
            429: ("RATE_LIMITED", "Too many requests"),
        }
        code, message = descriptions.get(exc.status_code, ("HTTP_ERROR", "Request failed"))
        return error_response(exc.status_code, code, message, exc.headers)

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception):
        # Log type only: exception messages can contain credentials or payloads.
        logger.error("Unhandled backend exception: %s", type(exc).__name__)
        return error_response(500, "INTERNAL_ERROR", "An unexpected error occurred")
