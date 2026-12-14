package com.ngomten.app

import com.ngomten.app.editor.TimelineMath
import com.ngomten.app.editor.TimelineMath.Clip
import com.ngomten.app.editor.TimelineMath.Timing
import com.ngomten.app.editor.TimelineMath.Trim
import org.junit.Assert.assertEquals
import org.junit.Test

/** The same cases as the web's reels-timeline maths: moves, trims and snaps. */
class TimelineMathTest {
    private val card = Clip("card", 2.0, 7.0, openEnd = false)
    private val logo = Clip("logo", 0.0, 20.0, openEnd = true)

    @Test fun moveKeepsLengthInsideTheVideo() {
        assertEquals(Timing(4.5, 5.0), TimelineMath.move(card, 2.5, 20.0))
        assertEquals(Timing(15.0, 5.0), TimelineMath.move(card, 30.0, 20.0))
        assertEquals(Timing(1.0, 5.0), TimelineMath.move(card, -5.0, 20.0, minStart = 1.0))
    }

    @Test fun moveSnapsByTheNearerEdge() {
        val snaps = TimelineMath.snapCandidates(listOf(card), "card", 20.0, 40.0)
        assertEquals(Timing(5.0, 5.0), TimelineMath.move(card, 2.94, 20.0, snaps, 0.15))
    }

    @Test fun openEndStaysOpen() {
        assertEquals(Timing(3.0, null), TimelineMath.move(logo, 3.0, 20.0))
        assertEquals(Timing(1.5, null), TimelineMath.trimStart(logo, 1.5, 20.0))
    }

    @Test fun trimEndAtTheVideoEndMeansUntilTheEnd() {
        assertEquals(Timing(2.0, 3.0), TimelineMath.trimEnd(card, -2.0, 20.0))
        assertEquals(Timing(2.0, null), TimelineMath.trimEnd(card, 40.0, 20.0))
        assertEquals(Timing(2.0, 0.1), TimelineMath.trimEnd(card, -10.0, 20.0))
    }

    @Test fun trimStartKeepsTheEnd() {
        assertEquals(Timing(4.0, 3.0), TimelineMath.trimStart(card, 2.0, 20.0))
    }

    @Test fun trimVideoKeepsHalfASecond() {
        assertEquals(Trim(9.5, 10.0), TimelineMath.trimVideo(0.0, 10.0, start = true, dt = 12.0, source = 30.0))
        assertEquals(Trim(0.0, null), TimelineMath.trimVideo(0.0, 10.0, start = false, dt = 25.0, source = 30.0))
    }

    @Test fun playheadActions() {
        assertEquals(Timing(10.0, 5.0), TimelineMath.startAt(card, 10.0, 20.0))
        assertEquals(Timing(2.0, 10.0), TimelineMath.endAt(card, 12.0, 20.0))
    }

    @Test fun zoomAndClock() {
        assertEquals(2.0, TimelineMath.stepZoom(1.0, 1), 0.0)
        assertEquals(0.25, TimelineMath.stepZoom(0.25, -1), 0.0)
        assertEquals("1:05", TimelineMath.clock(65.4))
        assertEquals("0:06,4", TimelineMath.clock(6.4, tenths = true))
        assertEquals(36.0, TimelineMath.scale(300.0, 40.0), 0.0)
    }
}
