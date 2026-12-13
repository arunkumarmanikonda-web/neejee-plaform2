package com.neejee.mobile;

import static org.junit.Assert.*;
import org.junit.Test;

public class WebsiteCheckoutTest {
    @Test public void opensOnlyWebsiteCheckoutAndPaymentRoutes() {
        assertTrue(WebsiteCheckout.isCheckoutPath("/checkout"));
        assertTrue(WebsiteCheckout.isCheckoutPath("/checkout/sample"));
        assertTrue(WebsiteCheckout.isCheckoutPath("/payment"));
        assertFalse(WebsiteCheckout.isCheckoutPath("/"));
        assertFalse(WebsiteCheckout.isCheckoutPath("/admin"));
        assertFalse(WebsiteCheckout.isCheckoutPath("/checkout/../admin"));
        assertFalse(WebsiteCheckout.isCheckoutPath("/checkout%2F..%2Fadmin"));
        assertFalse(WebsiteCheckout.isCheckoutPath(null));
    }
}
