import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Globe,
  MapPin,
  Navigation,
  Play,
  PlayCircle,
  X,
} from 'lucide-react';
import type { GroundedResponsePayload, MapEmbedMode } from '../../shared/types';

interface GroundedResultOverlayProps {
  backgroundColor: string;
  payload: GroundedResponsePayload;
  onOpenPlaceOnMap: (placeName: string, mode?: MapEmbedMode) => void;
  onClose: () => void;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const TRUSTED_YT_THUMB_HOSTS = new Set(['i.ytimg.com', 'img.youtube.com']);

function isSafeExternalHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeYouTubeThumbUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && TRUSTED_YT_THUMB_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function formatHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export const GroundedResultOverlay: React.FC<GroundedResultOverlayProps> = ({
  backgroundColor,
  payload,
  onOpenPlaceOnMap,
  onClose,
}) => {
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(() =>
    payload.youtubeVideoId && YOUTUBE_ID_REGEX.test(payload.youtubeVideoId)
      ? payload.youtubeVideoId
      : null
  );

  // Reset active video whenever a new grounded payload arrives
  useEffect(() => {
    setSelectedVideoId(
      payload.youtubeVideoId && YOUTUBE_ID_REGEX.test(payload.youtubeVideoId)
        ? payload.youtubeVideoId
        : null
    );
  }, [payload]);

  const safeVideos = (payload.youtubeVideos || []).filter(
    (v) => YOUTUBE_ID_REGEX.test(v.videoId) && isSafeYouTubeThumbUrl(v.thumbnailUrl)
  );
  const activeVideoMeta = selectedVideoId
    ? safeVideos.find((v) => v.videoId === selectedVideoId) || null
    : null;
  const otherVideos = selectedVideoId
    ? safeVideos.filter((v) => v.videoId !== selectedVideoId)
    : safeVideos;

  const safePlaces = (payload.places || []).filter((p) => p.name && isSafeExternalHttpsUrl(p.url));
  const safeSources = (payload.sources || []).filter((s) => isSafeExternalHttpsUrl(s.url));

  const kindLabel =
    payload.kind === 'maps'
      ? 'Google Maps Grounding'
      : payload.kind === 'youtube'
        ? selectedVideoId
          ? 'YouTube'
          : 'YouTube Results'
        : payload.kind === 'url_context'
          ? 'URL Context'
          : 'Google Search Grounding';

  const displayTitle = activeVideoMeta ? activeVideoMeta.title : payload.title;
  const displaySummary = activeVideoMeta
    ? [activeVideoMeta.channel, activeVideoMeta.duration, activeVideoMeta.views]
        .filter(Boolean)
        .join(' · ')
    : payload.summary;

  const paragraphs = displaySummary
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div
      style={{ backgroundColor }}
      className="absolute inset-0 z-30 flex flex-col min-h-0 px-5 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-hidden animate-fade-up"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-white/50 min-w-0">
          {payload.kind === 'youtube' && selectedVideoId && safeVideos.length > 1 ? (
            <button
              type="button"
              onClick={() => setSelectedVideoId(null)}
              className="inline-flex items-center gap-1.5 text-[11px] font-light tracking-widest uppercase text-white/65 hover:text-white transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Results</span>
            </button>
          ) : (
            <>
              {payload.kind === 'maps' ? (
                <MapPin className="w-3.5 h-3.5 text-sky-200/80 shrink-0" />
              ) : payload.kind === 'youtube' ? (
                <PlayCircle className="w-3.5 h-3.5 text-rose-200/80 shrink-0" />
              ) : (
                <Globe className="w-3.5 h-3.5 text-sky-200/80 shrink-0" />
              )}
              <span className="text-[11px] font-light tracking-widest uppercase truncate">{kindLabel}</span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 text-white/45 hover:text-white/90 transition shrink-0"
          aria-label="Close grounded view"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto no-scrollbar py-5 space-y-6">
        {/* Direct Privacy-Enhanced YouTube Player (frameless, zero borders/rings) */}
        {selectedVideoId && (
          <div className="w-full aspect-video overflow-hidden bg-black">
            <iframe
              key={selectedVideoId}
              title={displayTitle || 'YouTube video player'}
              src={`https://www.youtube-nocookie.com/embed/${selectedVideoId}?rel=0&autoplay=1`}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        )}

        <div className="space-y-2">
          <h2 className="text-xl font-extralight leading-snug text-white/95">{displayTitle}</h2>

          {/* Summary / Subtitle */}
          {paragraphs.length > 0 && (
            <div className="space-y-2.5 text-sm font-light leading-relaxed text-white/75 whitespace-pre-line">
              {paragraphs.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          )}

          {selectedVideoId && (
            <a
              href={`https://www.youtube.com/watch?v=${selectedVideoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 pt-1 text-xs font-light text-sky-200/80 hover:text-sky-100 underline underline-offset-4 transition"
            >
              <span>Open on YouTube</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {/* Quiet fallback notice without side border */}
        {payload.fallbackNotice && (
          <div className="text-[11px] font-light text-white/42">
            {payload.fallbackNotice}
          </div>
        )}

        {/* YouTube Multi-Option List: separated naturally by left-aligned thumbnails with zero bounding boxes */}
        {otherVideos.length > 0 && (
          <section className="space-y-4 pt-1">
            {selectedVideoId && (
              <div className="text-[10px] font-normal tracking-widest uppercase text-white/40">
                More YouTube Options
              </div>
            )}
            <div className="space-y-4">
              {otherVideos.map((video) => (
                <button
                  key={video.videoId}
                  type="button"
                  onClick={() => setSelectedVideoId(video.videoId)}
                  className="group w-full flex items-start gap-3.5 text-left transition"
                >
                  {/* Left-Aligned 16:9 Thumbnail */}
                  <div
                    data-force-dark="true"
                    className="relative w-32 h-[72px] rounded-md overflow-hidden bg-black/50 shrink-0"
                  >
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute inset-0 bg-black/15 group-hover:bg-black/35 flex items-center justify-center transition">
                      <Play className="w-5 h-5 text-white/90 fill-current drop-shadow" />
                    </span>
                    {video.duration && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.5 bg-black/75 text-[10px] font-normal tabular-nums text-white/95 leading-none">
                        {video.duration}
                      </span>
                    )}
                  </div>

                  {/* Right Metadata */}
                  <div className="min-w-0 flex-1 py-0.5 space-y-1">
                    <div className="text-sm font-light text-white/90 group-hover:text-white leading-snug line-clamp-2 transition">
                      {video.title}
                    </div>
                    <div className="text-[11px] font-light text-white/45 truncate">
                      {video.channel}
                    </div>
                    {video.views && (
                      <div className="text-[10px] font-light text-white/32 truncate">
                        {video.views}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Google Maps Grounded Places (Boundaryless typography + direct action links) */}
        {safePlaces.length > 0 && (
          <section className="space-y-4 pt-1">
            <div className="text-[10px] font-normal tracking-widest uppercase text-white/40">
              Places on Google Maps
            </div>
            <div className="space-y-5">
              {safePlaces.map((place, idx) => (
                <div key={`${place.url}-${idx}`} className="space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="text-base font-light text-white/95 min-w-0">{place.name}</div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenPlaceOnMap(place.name, 'place')}
                        className="inline-flex items-center gap-1 text-[11px] font-light text-white/55 hover:text-white transition"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Place</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPlaceOnMap(place.name, 'directions')}
                        className="inline-flex items-center gap-1 text-[11px] font-light text-sky-200/85 hover:text-white transition"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>Directions</span>
                      </button>
                    </div>
                  </div>

                  {place.reviewSnippets && place.reviewSnippets.length > 0 && (
                    <div className="space-y-1 pl-2">
                      {place.reviewSnippets.map((snippet, sIdx) => (
                        <p key={sIdx} className="text-xs font-light italic text-white/50 leading-snug">
                          &ldquo;{snippet}&rdquo;
                        </p>
                      ))}
                    </div>
                  )}

                  <a
                    href={place.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-light text-sky-200/75 hover:text-sky-100 underline underline-offset-4 transition"
                  >
                    <span>Open in Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Google Search / URL Context Citations (Boundaryless list) */}
        {safeSources.length > 0 && !selectedVideoId && (
          <section className="space-y-3 pt-1">
            <div className="text-[10px] font-normal tracking-widest uppercase text-white/40">
              Verified Sources
            </div>
            <div className="space-y-3.5">
              {safeSources.map((src, idx) => (
                <a
                  key={`${src.url}-${idx}`}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-3 py-0.5 transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-light text-white/85 group-hover:text-white truncate transition">
                      {src.title}
                    </div>
                    <div className="text-[11px] font-light text-white/38 truncate">
                      {formatHostname(src.url)}
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-white/35 group-hover:text-white/80 shrink-0 transition" />
                </a>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Quiet Footer Action */}
      <div className="pt-3 flex items-center justify-center">
        <button
          type="button"
          onClick={onClose}
          className="py-2 text-xs font-light tracking-widest uppercase text-white/40 hover:text-white/85 transition"
        >
          Done
        </button>
      </div>
    </div>
  );
};
