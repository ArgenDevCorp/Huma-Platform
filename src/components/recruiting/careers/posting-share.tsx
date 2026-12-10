import { useEffect, useState } from "react";
import { Link2, Linkedin, MessageCircle, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { shareUrl } from "@/lib/recruiting/careers-seo";

/**
 * Share a posting (P0.6). Plain links, no SDK or third-party script: each one carries its origin
 * (?source=) so the application records where it came from (P0.7). The system share sheet is
 * offered only on touch devices that have it, detected after mount (the server never shows it).
 */
export function PostingShare({
  url,
  jobTitle,
  company,
}: {
  url: string;
  jobTitle: string;
  company: string;
}) {
  const { t } = useT();
  const [native, setNative] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    setNative(
      typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches,
    );
  }, []);
  const text = t("atsUi.careers.shareText", { job: jobTitle, company });
  const linkClass =
    "inline-flex min-h-11 items-center gap-2 rounded-md border bg-card px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl(url, "copy"));
      setMessage(t("atsUi.careers.copied"));
    } catch {
      setMessage(t("atsUi.careers.copyFailed"));
    }
  }

  async function shareNative() {
    try {
      await navigator.share({ title: text, text, url: shareUrl(url, "other") });
    } catch {
      // Closing the share sheet is not an error worth showing.
    }
  }

  return (
    <div className="space-y-2">
      <div role="group" aria-label={t("atsUi.careers.shareLabel")} className="flex flex-wrap gap-2">
        {native && (
          <Button type="button" variant="outline" className="min-h-11" onClick={shareNative}>
            <Share2 className="h-4 w-4" aria-hidden="true" />
            {t("atsUi.careers.share")}
          </Button>
        )}
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void copy()}>
          <Link2 className="h-4 w-4" aria-hidden="true" />
          {t("atsUi.careers.copyLink")}
        </Button>
        <a
          className={linkClass}
          href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl(url, "linkedin"))}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Linkedin className="h-4 w-4" aria-hidden="true" />
          {t("atsUi.careers.shareLinkedin")}
          <span className="sr-only"> {t("atsUi.careers.newTab")}</span>
        </a>
        <a
          className={linkClass}
          href={`https://wa.me/?text=${encodeURIComponent(`${text} ${shareUrl(url, "whatsapp")}`)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          {t("atsUi.careers.shareWhatsapp")}
          <span className="sr-only"> {t("atsUi.careers.newTab")}</span>
        </a>
      </div>
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
        {message}
      </p>
    </div>
  );
}
