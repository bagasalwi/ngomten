package com.ngomten.app

import com.ngomten.app.editor.ConfigPaths
import com.ngomten.app.editor.parseLayout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class ConfigPathsTest {
    private val config = Json.parseToJsonElement("""{"headline":"Lama","cover":{"title":"A","size":3},"unknownFromServer":[1,2]}""").jsonObject

    @Test fun setKeepsEverythingElse() {
        val next = ConfigPaths.set(config, "headline", JsonPrimitive("Baru"))
        assertEquals("Baru", ConfigPaths.text(next, "headline"))
        assertEquals(config["unknownFromServer"], next["unknownFromServer"])
        assertEquals(config["cover"], next["cover"])
    }

    @Test fun nestedPathsAndRemoval() {
        val next = ConfigPaths.set(config, "cover.title", JsonPrimitive("B"))
        assertEquals("B", ConfigPaths.text(next, "cover.title"))
        assertEquals("3", ConfigPaths.text(next, "cover.size"))
        assertEquals(null, ConfigPaths.get(ConfigPaths.set(next, "cover.title", null), "cover.title"))
        assertEquals("x", ConfigPaths.text(ConfigPaths.set(config, "new.deep.key", JsonPrimitive("x")), "new.deep.key"))
    }

    @Test fun readsTheKitsLayout() {
        val layout = parseLayout("""{"frame":{"left":12.5,"top":0,"scale":0.25,"width":1080,"height":1920},"parts":[{"task":"judul","x":50,"y":900,"w":980,"h":220}]}""")
        assertNotNull(layout)
        assertEquals(0.25f, layout!!.scale)
        assertEquals("judul", layout.parts.single().task)
    }
}

class TeksHelpersTest {
    @Test fun boldWrapsAndUnwraps() {
        val v = androidx.compose.ui.text.input.TextFieldValue("Momen Avengers", androidx.compose.ui.text.TextRange(6, 14))
        val bold = com.ngomten.app.ui.editor.toggleBold(v)
        assertEquals("Momen **Avengers**", bold.text)
        assertEquals("Momen Avengers", com.ngomten.app.ui.editor.toggleBold(bold).text)
    }

    @Test fun categoriesSplitLikeTheRenderer() {
        assertEquals(listOf("Esports", "PMGC 2026", "Anime"), com.ngomten.app.ui.editor.splitCategories(" Esports, PMGC 2026 / Anime ,"))
    }
}
