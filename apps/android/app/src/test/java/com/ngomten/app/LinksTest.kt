package com.ngomten.app

import com.ngomten.app.data.normalizeServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LinksTest {
    @Test fun sharedTextKeepsOnlyTheLink() {
        assertEquals("https://x.com/akun/status/123", firstLink("Lihat ini https://x.com/akun/status/123"))
        assertEquals("https://www.instagram.com/reel/C9x/", firstLink("https://www.instagram.com/reel/C9x/"))
        assertEquals("https://vt.tiktok.com/ZS123", firstLink("Tonton (https://vt.tiktok.com/ZS123)."))
        assertNull(firstLink("tanpa link"))
    }

    @Test fun serverAddressGetsHttpsAndNoTrailingSlash() {
        assertEquals("https://mokusocial.mokultur.com", normalizeServer(" mokusocial.mokultur.com/ "))
        assertEquals("http://10.0.2.2:5173", normalizeServer("http://10.0.2.2:5173"))
        assertEquals("https://contoh.id", normalizeServer("https://contoh.id/"))
    }
}
