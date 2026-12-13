import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { BrandLoader } from "../components/BrandLoader";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { CornersOutIcon } from "@phosphor-icons/react/dist/csr/CornersOut";
import "./protected-video.css";
type Grant = { url: string; playbackToken: string; watermark: string };
export function ProtectedVideo({
  mediaId,
  title,
  autoStart = false,
  onEnded,
}: {
  mediaId: string;
  title: string;
  autoStart?: boolean;
  onEnded?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    frame = useRef<HTMLDivElement>(null),
    grantRef = useRef<Grant | null>(null),
    pending = useRef(false),
    generation = useRef(0),
    opening = useRef(false);
  const [grant, setGrant] = useState<Grant | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [fullscreen, setFullscreen] = useState(false),
    [needsPlay, setNeedsPlay] = useState(false),
    [portrait, setPortrait] = useState<boolean | null>(null);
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
  const open = useCallback(async () => {
    if (opening.current) return;
    opening.current = true;
    const operation = generation.current;
    setBusy(true);
    setPortrait(null);
    setError("");
    setNeedsPlay(false);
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
      opening.current = false;
      if (operation === generation.current) setBusy(false);
    }
  }, [mediaId]);
  useEffect(() => {
    if (!autoStart) return;
    let cancelled = false;
    // Defer until effect setup settles so Strict Mode cannot issue two grants.
    queueMicrotask(() => {
      if (!cancelled) void open();
    });
    return () => {
      cancelled = true;
    };
  }, [autoStart, open]);
  useEffect(() => {
    if (!grant) return;
    let cancelled = false;
    // WebKit can leave focus on the nearest focusable ancestor when the
    // launch button disappears. Do not steal it from an unrelated control.
    if (video.current && document.activeElement?.contains(video.current))
      video.current.focus({ preventScroll: true });
    if (document.hidden) setNeedsPlay(true);
    else
      void video.current?.play().catch((cause) => {
        if (!cancelled && cause?.name !== "AbortError") setNeedsPlay(true);
      });
    return () => {
      cancelled = true;
    };
  }, [grant]);
  // Wait for React to apply the video's aspect ratio before positioning
  // the controls. The metadata event can precede that layout change.
  useEffect(() => {
    const player = video.current;
    if (portrait !== null && player && document.activeElement === player)
      player.scrollIntoView({ block: "center", behavior: "instant" });
  }, [portrait]);
  return (
    <div className="protected-lesson">
      <div
        ref={frame}
        className={`protected-video-frame${portrait ? " is-portrait" : ""}`}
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
              onEnded={onEnded}
              onLoadedMetadata={(event) => {
                const player = event.currentTarget;
                setPortrait(player.videoHeight > player.videoWidth);
              }}
              onPlay={() => setNeedsPlay(false)}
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
        ) : busy ? (
          <BrandLoader label="Checking lesson access…" />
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
              <PlayIcon size={18} weight="fill" aria-hidden="true" />
              {busy ? "Checking access…" : "Open lesson video"}
            </button>
          </div>
        )}
      </div>
      {error && (
        <p className="academy-error" role="alert">
          {error}
        </p>
      )}
      {grant && needsPlay && (
        <div className="video-play-prompt" role="status">
          <p>Your browser needs a tap to start playback.</p>
          <button
            type="button"
            className="academy-button"
            onClick={() => {
              void video.current?.play().catch(() => setNeedsPlay(true));
            }}
          >
            <PlayIcon size={18} weight="fill" aria-hidden="true" />
            Play video
          </button>
        </div>
      )}
      <div className="video-licence-note">
        <p>
          Personal viewing only. No sharing, downloading, screenshots or
          recording, except where permitted by law.{" "}
          <a href="/copyright">Content licence</a>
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
            <CornersOutIcon size={18} aria-hidden="true" />
            Toggle fullscreen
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
