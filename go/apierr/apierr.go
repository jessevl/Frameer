// @file apierr.go
// @description Writes the Miniflux-shaped error body {"error_message": "..."} with the message exactly as given. PocketBase's own error helpers (e.NotFoundError and friends) add a trailing full stop to messages, which would change the texts the app shows.
// Used by: Lighthouse's and Reel's route packages (their Miniflux-shaped v1 APIs).
package apierr

import (
	"net/http"

	"ganigeorgiev.com/pocketbase/pocketbase/core"
)

// Write answers with status and {"error_message": message}.
func Write(e *core.RequestEvent, status int, message string) error {
	return e.JSON(status, map[string]string{"error_message": message})
}

func BadRequest(e *core.RequestEvent, message string) error {
	return Write(e, http.StatusBadRequest, message)
}
func Forbidden(e *core.RequestEvent, message string) error {
	return Write(e, http.StatusForbidden, message)
}
func NotFound(e *core.RequestEvent, message string) error {
	return Write(e, http.StatusNotFound, message)
}

// Internal logs the cause and answers a generic 500; the cause is never sent to the client.
func Internal(e *core.RequestEvent, err error) error {
	e.App.Logger().Error("v1 request failed", "method", e.Request.Method, "path", e.Request.URL.Path, "error", err)
	return Write(e, http.StatusInternalServerError, "Internal Server Error")
}
