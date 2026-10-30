import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import "./protected-video.css";
type Grant = { url: string; playbackToken: string; watermark: string };
export function ProtectedVideo({
  mediaId,
  title,
}: {
  mediaId: string;
  title: string;
}) {
  const video = useRef<HTMLVideoElement>(null),
    frame = useRef<HTMLDivElement>(null),
    grantRef = useRef<Grant | null>(null),
    pending = useRef(false),
    generation = useRef(0);
  const [grant, setGrant] = useState<Grant | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    setFullscreen(Boolean(frame.current?.requestFullscreen));
  }, []);
  const release = useCallback(() => {
    const current = grantRef.current;
    if (!current) return;
    grantRef.current = null;
    void api(
      `/media/${mediaId}/playback`,
      "DELETE",
      { playbackToken: current.playbackToken },
      { keepalive: true },
    ).catch(() => {});
  }, [mediaId]);
  useEffect(() => {
    generation.current++;
    let alive = true;
    const renew = async () => {
      const current = grantRef.current;
      if (!current || document.hidden || pending.current) return;
      pending.current = true;
      try {
        await api(`/media/${mediaId}/playback`, "PUT", {
          playbackToken: current.playbackToken,
        });
      } catch (cause) {
        if (alive && grantRef.current === current) {
          video.current?.pause();
          grantRef.current = null;
          setGrant(null);
          setError((cause as Error).message);
        }
      } finally {
        pending.current = false;
      }
    };
    const visibility = () => {
      if (document.hidden) video.current?.pause();
      else void renew();
    };
    const timer = setInterval(() => void renew(), 30000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", release);
    return () => {
      alive = false;
      generation.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [mediaId, release]);
  async function open() {
    const operation = generation.current;
    setBusy(true);
    setError("");
    try {
      const current = await api<Grant>(
        `/media/${mediaId}/playback`,
        "POST",
        {},
      );
      if (operation !== generation.current) {
        void api(
          `/media/${mediaId}/playback`,
          "DELETE",
          { playbackToken: current.playbackToken },
          { keepalive: true },
        ).catch(() => {});
        return;
      }
      if (
        current.url !==
        `/api/media/${mediaId}?playback=${current.playbackToken}`
      )
        throw new Error(
          "The video service returned an unexpected destination.",
        );
      grantRef.current = current;
      setGrant(current);
    } catch (cause) {
      if (operation === generation.current) setError((cause as Error).message);
    } finally {
      if (operation === generation.current) setBusy(false);
    }
  }
  return (
    <div className="protected-lesson">
      <div
        ref={frame}
        className="protected-video-frame"
        onContextMenu={(event) => event.preventDefault()}
        onDragStart={(event) => event.preventDefault()}
      >
        {grant ? (
          <>
            <video
              ref={video}
              controls
              playsInline
              preload="metadata"
              controlsList="nodownload noremoteplayback nofullscreen"
              disablePictureInPicture
              disableRemotePlayback
              src={grant.url}
              aria-label={title}
              onError={() => {
                release();
                setError(
                  "Playback could not continue. Reopen the video to refresh your access.",
                );
                setGrant(null);
              }}
            />
            <span className="video-watermark" aria-hidden="true">
              <strong>JATHLETEB</strong>
              <span>Licensed to {grant.watermark}</span>
            </span>
          </>
        ) : (
          <div className="protected-video-start">
            <p>PERSONAL COURSE ACCESS</p>
            <h2>{title}</h2>
            <button
              type="button"
              className="academy-button"
              onClick={() => void open()}
              disabled={busy}
            >
              {busy ? "Checking access…" : "Open lesson video →"}
            </button>
          </div>
        )}
      </div>
      {error && (
        <p className="academy-error" role="alert">
          {error}
        </p>
      )}
      <div className="video-licence-note">
        <p>
          Personal viewing only. No sharing, downloading, screenshots or
          recording, except where permitted by law.{" "}
          <a href="/copyright">Content licence ↗</a>
        </p>
        {grant && fullscreen && (
          <button
            type="button"
            className="academy-secondary"
            onClick={() => {
              if (document.fullscreenElement)
                void document.exitFullscreen().catch(() => {});
              else void frame.current?.requestFullscreen().catch(() => {});
            }}
          >
            Expand video ↗
          </button>
        )}
      </div>
      <p className="video-print-notice">
        Video lessons are available through your personal learning account and
        cannot be printed.
      </p>
    </div>
  );
}
