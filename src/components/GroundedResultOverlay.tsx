import React from 'react';
import { ExternalLink, Globe, MapPin, Navigation, PlayCircle, X } from 'lucide-react';
import type { GroundedResponsePayload } from '../../shared/types';

interface GroundedResultOverlayProps {
  backgroundColor: string;
  payload: GroundedResponsePayload;
  onOpenPlaceOnMap: (placeName: string) => void;
  onClose: () => void;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

function isSafeExternalHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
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
  const validYoutubeId =
    payload.youtubeVideoId && YOUTUBE_ID_REGEX.test(payload.youtubeVideoId)
      ? payload.youtubeVideoId
      : null;

  const safePlaces = (payload.places || []).filter((p) => p.name && isSafeExternalHttpsUrl(p.url));
  const safeSources = (payload.sources || []).filter((s) => isSafeExternalHttpsUrl(s.url));

  const kindLabel =
    payload.kind === 'maps'
      ? 'Google Maps Grounding'
      : payload.kind === 'youtube'
        ? 'YouTube Analysis'
        : payload.kind === 'url_context'
          ? 'URL Context'
          : 'Google Search Grounding';

  const paragraphs = payload.summary
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div
      style={{ backgroundColor }}
      className="absolute inset-0 z-30 flex flex-col px-6 py-7 animate-fade-up"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-white/50">
          {payload.kind === 'maps' ? (
            <MapPin className="w-3.5 h-3.5 text-sky-200/80" />
          ) : payload.kind === 'youtube' ? (
            <PlayCircle className="w-3.5 h-3.5 text-rose-200/80" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-sky-200/80" />
          )}
          <span className="text-[11px] font-light tracking-widest uppercase">{kindLabel}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 text-white/45 hover:text-white/90 transition"
          aria-label="Close grounded view"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto no-scrollbar py-5 space-y-6">
        <h2 className="text-xl font-extralight leading-snug text-white/95">{payload.title}</h2>

        {/* Optional Privacy-Enhanced YouTube Player */}
        {validYoutubeId && (
          <div className="w-full aspect-video rounded-2xl overflow-hidden bg-black/60 ring-1 ring-white/10">
            <iframe
              title="YouTube video player"
              src={`https://www.youtube-nocookie.com/embed/${validYoutubeId}?rel=0`}
              className="w-full h-full border-0"
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        )}

        {/* Grounded Summary */}
        <div className="space-y-3 text-sm font-light leading-relaxed text-white/80 whitespace-pre-line">
          {paragraphs.length > 0 ? (
            paragraphs.map((para, i) => <p key={i}>{para}</p>)
          ) : (
            <p>{payload.summary}</p>
          )}
        </div>

        {/* Google Maps Grounded Places (Mandatory clickable Maps links + review snippets + in-OS Map summon) */}
        {safePlaces.length > 0 && (
          <section className="space-y-2.5 pt-1">
            <div className="text-[10px] font-normal tracking-widest uppercase text-white/45">
              Places on Google Maps
            </div>
            <div className="space-y-2.5">
              {safePlaces.map((place, idx) => (
                <div
                  key={`${place.url}-${idx}`}
                  className="rounded-2xl bg-white/[0.04] px-4 py-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-light text-white/95">{place.name}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenPlaceOnMap(place.name)}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-light text-white/90 shrink-0 transition"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>Map</span>
                    </button>
                  </div>

                  {place.reviewSnippets && place.reviewSnippets.length > 0 && (
                    <div className="space-y-1.5 border-l border-white/15 pl-3">
                      {place.reviewSnippets.map((snippet, sIdx) => (
                        <p key={sIdx} className="text-xs font-light italic text-white/55 leading-snug">
                          &ldquo;{snippet}&rdquo;
                        </p>
                      ))}
                    </div>
                  )}

                  <a
                    href={place.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-light text-sky-200/85 hover:text-sky-100 underline underline-offset-4 transition"
                  >
                    <span>Open in Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Google Search / URL Context Citations */}
        {safeSources.length > 0 && (
          <section className="space-y-2 pt-1">
            <div className="text-[10px] font-normal tracking-widest uppercase text-white/45">
              Verified Sources
            </div>
            <div className="space-y-2">
              {safeSources.map((src, idx) => (
                <a
                  key={`${src.url}-${idx}`}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.035] hover:bg-white/[0.08] px-4 py-3 transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-light text-white/90 truncate">{src.title}</div>
                    <div className="text-[11px] font-light text-white/40 truncate">
                      {formatHostname(src.url)}
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-white/40 shrink-0" />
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
