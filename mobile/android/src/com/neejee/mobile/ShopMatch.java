package com.neejee.mobile;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class ShopMatch {
    final String title, detail, path, photo;
    private ShopMatch(String title, String detail, String path, String photo) {
        this.title = title; this.detail = detail; this.path = path; this.photo = photo;
    }

    static List<ShopMatch> parse(String json) throws JSONException {
        JSONObject response = new JSONObject(json);
        List<ShopMatch> matches = new ArrayList<>();
        append(matches, response.getJSONArray("results"), false);
        append(matches, response.getJSONArray("enquiries"), true);
        return matches;
    }

    private static void append(List<ShopMatch> matches, JSONArray rows, boolean enquiry) throws JSONException {
        for (int i = 0; i < rows.length(); i++) {
            JSONObject item = rows.getJSONObject(i);
            String name = item.getString("name");
            String key = item.getString(enquiry ? "id" : "slug");
            if (name.isEmpty() || key.isEmpty() || key.equals(".") || key.equals("..") || key.contains("/")) continue;
            String path, detail;
            if (enquiry) {
                String group = item.getString("group");
                if (!group.equals("sarees") && !group.equals("suits")) continue;
                path = "/edits/" + group + "?piece=" + encode(key);
                detail = "Enquire about this piece";
            } else {
                path = "/products/" + encode(key);
                long paise = item.optLong("sellingPrice",-1);
                detail = paise > 0 ? "₹" + NumberFormat.getNumberInstance(new Locale("en","IN")).format(paise / 100.0) : "View piece";
                if (!item.isNull("inStock") && !item.getBoolean("inStock")) detail += " · Out of stock";
            }
            matches.add(new ShopMatch(name, detail, path, item.isNull("image") ? null : item.getString("image")));
        }
    }

    private static String encode(String value) {
        try { return URLEncoder.encode(value,"UTF-8").replace("+","%20"); }
        catch (UnsupportedEncodingException impossible) { throw new AssertionError(impossible); }
    }
}
