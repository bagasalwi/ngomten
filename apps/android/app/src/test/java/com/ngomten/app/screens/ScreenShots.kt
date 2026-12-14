package com.ngomten.app.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.graphics.Color
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.captureRoboImage
import com.ngomten.app.data.CaptionDto
import com.ngomten.app.data.CaptionJobDto
import com.ngomten.app.data.ContentDetailResponse
import com.ngomten.app.data.ContentDto
import com.ngomten.app.data.DownloadByDto
import com.ngomten.app.data.DownloadDto
import com.ngomten.app.data.MeResponse
import com.ngomten.app.data.MembershipDto
import com.ngomten.app.data.OutputDto
import com.ngomten.app.data.OutputFormatDto
import com.ngomten.app.data.PersistentCookieJar
import com.ngomten.app.data.ServerStore
import com.ngomten.app.data.Session
import com.ngomten.app.data.TemplateChoiceDto
import com.ngomten.app.data.UserDto
import com.ngomten.app.data.WorkIdentityDto
import com.ngomten.app.data.WorkspaceDto
import com.ngomten.app.download.SaveState
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.content.ContentDetailContent
import com.ngomten.app.ui.content.ContentDetailState
import com.ngomten.app.ui.content.ContentListContent
import com.ngomten.app.ui.content.ContentListState
import com.ngomten.app.ui.content.DetailActions
import com.ngomten.app.ui.create.CreateContent
import com.ngomten.app.ui.create.CreateEditor
import com.ngomten.app.ui.create.CreateState
import com.ngomten.app.ui.create.StartMode
import com.ngomten.app.ui.home.HomeContent
import com.ngomten.app.ui.home.HomeState
import com.ngomten.app.ui.login.LoginScreen
import com.ngomten.app.ui.more.MoreContent
import com.ngomten.app.ui.nav.BottomBarContent
import com.ngomten.app.ui.nav.CreateFab
import com.ngomten.app.ui.settings.SettingsScreen
import com.ngomten.app.ui.theme.NgomtenTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Screenshots of every screen, light and dark, at Pixel 7 size (412 × 915 dp), from sample data:
 * the visual check for layout work (`./gradlew :app:testDebugUnitTest` writes them to
 * app/build/screenshots). Not a pass/fail comparison yet.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w412dp-h915dp-xxhdpi")
class ScreenShots {
    @get:Rule val compose = createComposeRule()

    private fun shoot(name: String, dark: Boolean, content: @Composable () -> Unit) {
        val app = ApplicationProvider.getApplicationContext<android.app.Application>()
        val session = Session(ServerStore(app), PersistentCookieJar(app))
        compose.setContent {
            CompositionLocalProvider(LocalSession provides session) {
                NgomtenTheme(dark = dark) { content() }
            }
        }
        compose.onRoot().captureRoboImage("build/screenshots/$name-${if (dark) "dark" else "light"}.png")
    }

    /** A top-level screen with the bottom bar, as in the app. */
    @Composable
    private fun WithBar(tab: String, content: @Composable () -> Unit) {
        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            bottomBar = { BottomBarContent(tab) {} },
            floatingActionButton = { if (tab == "Dashboard" || tab == "Konten") CreateFab({}) },
        ) { padding ->
            androidx.compose.foundation.layout.Box(Modifier.padding(padding)) { content() }
        }
    }

    private fun home(dark: Boolean) = shoot("01-dashboard", dark) {
        WithBar("Dashboard") { HomeContent(Sample.me, Sample.home, {}, {}, {}, {}, {}, {}, {}) }
    }
    private fun list(dark: Boolean) = shoot("02-konten", dark) {
        WithBar("Konten") { ContentListContent(ContentListState(items = Sample.contents, loading = false), {}, {}, {}, {}, {}) }
    }
    private fun detail(dark: Boolean) = shoot("03-detail", dark) {
        ContentDetailContent(Sample.detailState, SnackbarHostState(), DetailActions())
    }
    private fun detailOptions(dark: Boolean) = shoot("04-detail-caption-options", dark) {
        ContentDetailContent(Sample.detailState.copy(captionJob = Sample.captionJob), SnackbarHostState(), DetailActions())
    }
    private fun createLink(dark: Boolean) = shoot("05-buat-link", dark) {
        CreateContent(Sample.create, object : CreateEditor {}, {}, {}, {}, {})
    }
    private fun createTemplate(dark: Boolean) = shoot("06-buat-template", dark) {
        CreateContent(Sample.create.copy(mode = StartMode.Template, templateFormat = "single", templateId = "tmpl_classic_white_images"), object : CreateEditor {}, {}, {}, {}, {})
    }
    private fun more(dark: Boolean) = shoot("07-lainnya", dark) {
        WithBar("Lainnya") { MoreContent(Sample.me, {}, {}, {}) }
    }
    private fun settings(dark: Boolean) = shoot("08-pengaturan", dark) { SettingsScreen(onBack = {}) }
    private fun login(dark: Boolean) = shoot("09-masuk", dark) { LoginScreen() }

    @Test fun dashboardLight() = home(false)
    @Test fun dashboardDark() = home(true)
    @Test fun kontenLight() = list(false)
    @Test fun kontenDark() = list(true)
    @Test fun detailLight() = detail(false)
    @Test fun detailDark() = detail(true)
    @Test fun detailOptionsLight() = detailOptions(false)
    @Test fun createLinkLight() = createLink(false)
    @Test fun createLinkDark() = createLink(true)
    @Test fun createTemplateLight() = createTemplate(false)
    @Test fun moreLight() = more(false)
    @Test fun settingsLight() = settings(false)
    @Test fun settingsDark() = settings(true)
    @Test fun loginLight() = login(false)
    @Test fun loginDark() = login(true)
    @Test fun moreDark() = more(true)
    private fun timeline(dark: Boolean) = shoot("11-editor-waktu", dark) {
        Column(Modifier.fillMaxSize()) {
            Box(Modifier.weight(1f).fillMaxWidth().background(Color(0xFFEFEFEF)))
            com.ngomten.app.ui.editor.TimelinePanel(Sample.editorTimeline, emptyList(), {}, {}, { _, _ -> }, {}, {})
        }
    }
    @Test fun timelineLight() = timeline(false)
    @Test fun timelineDark() = timeline(true)
    @Test fun createOptionsLight() = shoot("10-buat-opsi-lain", false) {
        CreateContent(Sample.create.copy(context = "Anime: Frieren", identity = WorkIdentityDto("Frieren", "anime", "Season 2")), object : CreateEditor {}, {}, {}, {}, {})
    }
}

/** Sample data in the shape the server sends. */
object Sample {
    val editorTimeline = com.ngomten.app.editor.NativeEditorState(
        loading = false, time = 6.4, duration = 35.0,
        timeline = com.ngomten.app.data.TimelineDto(
            clips = listOf(
                com.ngomten.app.data.TimelineClipDto("card", "card", "Kartu", 2.0, 9.0),
                com.ngomten.app.data.TimelineClipDto("logo", "logo", "Logo", 0.0, 30.0, openEnd = true),
                com.ngomten.app.data.TimelineClipDto("i1", "insert", "Gambar 1", 12.0, 16.0),
            ),
            range = com.ngomten.app.data.TimeRangeDto(1.0, 30.0), trim = true,
        ),
        wave = com.ngomten.app.data.WaveformDto(0.05, 35.0, List(700) { kotlin.math.abs(kotlin.math.sin(it / 9.0)) * (0.4 + 0.6 * ((it * 37) % 11) / 11.0) }),
    )

    val me = MeResponse(
        user = UserDto("usr_1", "bagas", "Bagas Alwi", "bagas@contoh.id", "admin", twoFactor = true),
        workspace = WorkspaceDto("ws_1", "Mokultur", "mokultur", "admin"),
        membership = MembershipDto("ws_1", "admin"),
        workspaces = listOf(WorkspaceDto("ws_1", "Mokultur", "mokultur", "admin"), WorkspaceDto("ws_2", "Ngobrolin Kultur", "ngobrolin", "creator")),
    )

    private fun content(id: String, title: String, stage: String, outputs: Int, at: String) =
        ContentDto(id = id, title = title, displayTitle = title, pipelineStage = stage, outputCount = outputs, createdAt = at)

    val contents = listOf(
        content("cnt_a1", "Gagal Move On Sama Orchestra Satu Ini, Momen Avengers Endgame Portals Selalu Bikin Merinding", "rendered", 1, "2026-12-13T05:41:48.000Z"),
        content("cnt_b2", "Frieren Season 2 resmi tayang Januari", "downloaded", 2, "2026-12-13T02:42:42.000Z"),
        content("cnt_c3", "5 fakta studio animasi yang jarang dibahas", "caption_ready", 1, "2026-12-12T09:10:00.000Z"),
        content("cnt_d4", "Game indie lokal masuk nominasi festival", "awaiting_caption", 1, "2026-12-12T04:00:00.000Z"),
        content("cnt_e5", "Trailer baru Chainsaw Man: Reze Arc", "ingesting", 0, "2026-12-11T14:30:00.000Z"),
        content("cnt_f6", "Kutipan minggu ini", "published", 1, "2026-12-10T11:00:00.000Z"),
        content("cnt_g7", "Bedah opening paling ikonik tahun ini", "failed", 1, "2026-12-09T08:00:00.000Z"),
    )

    val home = HomeState(loading = false, readyToDownload = 3, withoutCaption = 1, processing = listOf(contents[4]), recent = contents.take(5))

    private const val CAPTION = "Rise Orchestra membawakan \"Portals\" dari Avengers: Endgame, dan adegan para pahlawan kembali itu terasa lagi di gedung konser.\n\nMusiknya ditulis Alan Silvestri untuk momen paling ditunggu di film itu.\n\nKamu paling merinding di bagian mana?\n\n#marvel #avengers #endgame #orchestra #filmscore"

    val detailState = ContentDetailState(
        loading = false,
        detail = ContentDetailResponse(
            content = contents[0].copy(context = "Film: Avengers: Endgame"),
            outputs = listOf(
                OutputDto("out_1", "video", "Reels Card Reel", "rendered", "tmpl_reels_card"),
                OutputDto("out_2", "carousel", "Classic White", "ready", "tmpl_classic_white_images"),
            ),
            captions = listOf(CaptionDto("cap_1", CAPTION, null, "2026-12-13T05:45:00.000Z")),
            downloads = listOf(DownloadDto("dl_1", "out_1", "web", "video", "2026-12-13T12:07:00.000Z", "current", DownloadByDto("Bagas Alwi", "bagasalwi"))),
            workIdentity = WorkIdentityDto("Avengers: Endgame", "film", ""),
        ),
        saves = mapOf("out_2" to SaveState.Running(42)),
    )

    val captionJob = CaptionJobDto(
        id = "gen_1", status = "ready", usedAI = true,
        previews = listOf(CAPTION, "Versi kedua: lebih singkat.\n\n#marvel #avengers #endgame #orchestra #filmscore", "Versi ketiga.\n\n#marvel #avengers #endgame #orchestra #filmscore"),
    )

    val create = CreateState(
        link = "https://www.instagram.com/reel/DCx9…",
        formats = listOf(
            OutputFormatDto("video", "Reels / video", "9:16 · 1080 × 1920", "tmpl_classic_white_reels", listOf(
                TemplateChoiceDto("tmpl_classic_white_reels", "Mokultur Classic White Reels (1080x1920)", true),
                TemplateChoiceDto("tmpl_reels_card", "Mokultur Reels Card", true),
            )),
            OutputFormatDto("carousel", "Carousel", "4:5 · beberapa halaman", "tmpl_classic_white_images", listOf(TemplateChoiceDto("tmpl_classic_white_images", "Mokultur Classic White Images (1080x1350)", true))),
            OutputFormatDto("single", "Gambar tunggal", "4:5 · satu gambar", "tmpl_classic_white_images", listOf(
                TemplateChoiceDto("tmpl_classic_white_images", "Mokultur Classic White Images (1080x1350)", true),
                TemplateChoiceDto("layer:abc", "Kreatif · Obrolan (Post)"),
                TemplateChoiceDto("tmpl_quote", "Stiker · Berita"),
            )),
        ),
        plan = mapOf("video" to "tmpl_classic_white_reels"),
    )
}
