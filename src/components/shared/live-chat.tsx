import Script from "next/script";

/** Smartsupp's public widget key (it is shipped to every browser, not a secret). */
const SMARTSUPP_KEY = "0ce4a77858eecf6c24403f15f9a11d6725011611";

/**
 * Smartsupp live chat. Rendered by both the marketing and the dashboard layouts; the
 * `window.smartsupp` guard (and the shared Script id) loads it once per tab.
 *
 * `raiseOnMobile` lifts the bubble above the dashboard's bottom navigation on small screens.
 */
export function LiveChat({ raiseOnMobile = false }: { raiseOnMobile?: boolean }) {
  const offset = raiseOnMobile ? `_smartsupp.offsetY = window.innerWidth < 1024 ? 84 : 0;` : "";
  return (
    <Script id="smartsupp-live-chat" strategy="afterInteractive">
      {`var _smartsupp = _smartsupp || {};
_smartsupp.key = '${SMARTSUPP_KEY}';
${offset}
window.smartsupp||(function(d) {
  var s,c,o=smartsupp=function(){ o._.push(arguments)};o._=[];
  s=d.getElementsByTagName('script')[0];c=d.createElement('script');
  c.type='text/javascript';c.charset='utf-8';c.async=true;
  c.src='https://www.smartsuppchat.com/loader.js?';s.parentNode.insertBefore(c,s);
})(document);`}
    </Script>
  );
}
