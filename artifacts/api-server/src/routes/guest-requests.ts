import { Router, type IRouter, type Request, type Response } from "express";
import {
  addRequest,
  assertSessionId,
  authorizeOwner,
  deleteRequest,
  getSessionOpen,
  getSessionOwnerClient,
  GuestRequestError,
  listRequests,
  setSessionOpen,
  setSessionOwnerClient,
} from "../lib/guest-requests";
import { sendPushNotification } from "./push";

// Guest song requests. Owner calls (reading the list, closing, deleting) need the host's
// secret in the X-Owner-Secret header; see lib/guest-requests.ts.
const router: IRouter = Router();

function ownerSecret(req: Request): string | undefined {
  return req.header("x-owner-secret") ?? undefined;
}

function handleError(res: Response, error: unknown) {
  if (error instanceof GuestRequestError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  throw error;
}

// Guests get only the open flag; the host (with the owner secret) also gets the requests.
router.get("/guest-requests/:sessionId", async (req, res) => {
  try {
    const sessionId = assertSessionId(req.params.sessionId);
    const open = await getSessionOpen(sessionId);
    if (!ownerSecret(req)) {
      res.json({ open });
      return;
    }
    await authorizeOwner(sessionId, ownerSecret(req));
    res.json({ open, requests: await listRequests(sessionId) });
  } catch (error) {
    handleError(res, error);
  }
});

// Register the host's device for push notifications.
router.put("/guest-requests/:sessionId/owner", async (req, res) => {
  try {
    const sessionId = assertSessionId(req.params.sessionId);
    await authorizeOwner(sessionId, ownerSecret(req));
    const clientId = typeof req.body?.clientId === "string" ? req.body.clientId.trim().slice(0, 200) : "";
    if (clientId) await setSessionOwnerClient(sessionId, clientId);
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
});

router.patch("/guest-requests/:sessionId/open", async (req, res) => {
  try {
    const sessionId = assertSessionId(req.params.sessionId);
    await authorizeOwner(sessionId, ownerSecret(req));
    const open = Boolean(req.body?.open);
    await setSessionOpen(sessionId, open);
    res.json({ ok: true, open });
  } catch (error) {
    handleError(res, error);
  }
});

router.post("/guest-requests", async (req, res) => {
  try {
    const { sessionId: rawSessionId, guestName, song, artist } = req.body ?? {};
    if (typeof rawSessionId !== "string" || typeof song !== "string" || !song.trim()) {
      res.status(400).json({ error: "sessionId and song are required" });
      return;
    }
    const sessionId = assertSessionId(rawSessionId);
    const item = await addRequest({
      sessionId,
      guestName: (typeof guestName === "string" && guestName.trim() ? guestName.trim() : "Guest").slice(0, 60),
      song: song.trim().slice(0, 100),
      artist: typeof artist === "string" && artist.trim() ? artist.trim().slice(0, 80) : undefined,
    });

    const ownerClientId = await getSessionOwnerClient(sessionId);
    if (ownerClientId) {
      await sendPushNotification({
        clientId: ownerClientId,
        title: "🎵 New song request",
        body: `${item.guestName} requested: ${item.song}${item.artist ? ` — ${item.artist}` : ""}`,
        data: { type: "guest_request", sessionId, requestId: item.id },
      });
    }

    res.json({ ok: true, id: item.id });
  } catch (error) {
    handleError(res, error);
  }
});

router.delete("/guest-requests/:sessionId/:id", async (req, res) => {
  try {
    const sessionId = assertSessionId(req.params.sessionId);
    await authorizeOwner(sessionId, ownerSecret(req));
    await deleteRequest(sessionId, String(req.params.id).slice(0, 64));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
});

export default router;
