package com.neejee.mobile;

import static org.junit.Assert.*;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;
import org.json.JSONException;
import org.junit.Test;

public class ShopMatchTest {
    @Test public void mapsLiveProductsAndBothEnquiryCollections() throws Exception {
        String json = new String(Files.readAllBytes(Paths.get(System.getProperty("neejee.searchFixture"))), java.nio.charset.StandardCharsets.UTF_8);
        List<ShopMatch> matches = ShopMatch.parse(json);
        assertEquals(4, matches.size());
        assertEquals("/products/istanbul-lamp", matches.get(0).path);
        assertEquals("₹4,999", matches.get(0).detail);
        assertEquals("₹1,200.5 · Out of stock", matches.get(1).detail);
        assertEquals("/edits/sarees?piece=surkh", matches.get(2).path);
        assertEquals("/edits/suits?piece=wine-suit", matches.get(3).path);
        assertEquals("Enquire about this piece", matches.get(3).detail);
        assertNull(matches.get(3).photo);
        assertTrue(ShopMatch.parse("{\"results\":[],\"enquiries\":[]}").isEmpty());
    }
    @Test(expected = JSONException.class) public void rejectsUnavailableCatalogue() throws Exception {
        ShopMatch.parse("{\"error\":\"Temporarily unavailable\"}");
    }
}
