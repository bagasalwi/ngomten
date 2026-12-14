/** Browser entry of the preview kit: exposes it as window.NgomtenPreview for the Android app. */
import * as kit from "./kit";

(window as unknown as { NgomtenPreview: typeof kit }).NgomtenPreview = kit;
