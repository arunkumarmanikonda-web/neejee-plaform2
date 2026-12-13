// This marker belongs to the current browser tab. Cookies and local storage
// are shared between the installed storefront and ordinary website tabs.
const tabKey = 'neejee.android.context';
type Context = 'storefront' | 'checkout-browser' | null;

export function androidContext(): Context {
  const url = new URL(window.location.href);
  const launch = url.searchParams.get('source') === 'neejee-android' && url.pathname === '/';
  const checkout = url.searchParams.get('njContext') === 'checkout-browser';
  try {
    if (checkout || launch) sessionStorage.setItem(tabKey, checkout ? 'checkout-browser' : 'storefront');
    const value = sessionStorage.getItem(tabKey);
    return value === 'storefront' || value === 'checkout-browser' ? value : null;
  } catch {
    return checkout ? 'checkout-browser' : launch ? 'storefront' : null;
  }
}
