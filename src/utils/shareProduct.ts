export interface ShareProductResult {
  method: "native" | "clipboard" | "cancelled" | "error";
  url: string;
}

export function getProductShareUrl(slug: string): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/product/${slug}`;
  }
  return `https://mini-mall.uz/product/${slug}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.top = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function shareProductLink(params: {
  slug: string;
  title: string;
  text?: string;
}): Promise<ShareProductResult> {
  const url = getProductShareUrl(params.slug);

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: params.title,
        text: params.text || params.title,
        url,
      });
      return { method: "native", url };
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return { method: "cancelled", url };
      }
      // Fall back to clipboard copy if native share failed
    }
  }

  const copied = await copyTextToClipboard(url);
  return { method: copied ? "clipboard" : "error", url };
}

