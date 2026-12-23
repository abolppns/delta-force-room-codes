"""Map-page visual fixes (Spider's phone screenshots, 2026-12-12).

Leaflet controls were default white boxes, map panels painted above
the drawer, markers merged into a blob at fit zoom, and page text
hid behind the floating bottom nav.
"""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class MapUiFixes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.map_css = read("web/assets/css/map.css")
        cls.app_css = read("web/assets/css/app.css")
        cls.engine = read("web/assets/js/map-engine.js")

    def test_map_wrap_is_own_stacking_context(self):
        # Leaflet's internal z-indexes (400-1000) must stay below the
        # drawer (60) / backdrop (55) / bottom nav (40) / header (20).
        self.assertIn("isolation: isolate", self.map_css)
        wrap = self.map_css.split(".map-wrap {", 1)[1].split("}", 1)[0]
        self.assertIn("z-index: 0", wrap)

    def test_leaflet_controls_use_tokens_not_white(self):
        for sel in (".leaflet-bar a", ".leaflet-control-layers",
                    ".leaflet-popup-content-wrapper"):
            self.assertIn(sel, self.map_css)
        self.assertIn("accent-color: var(--accent)", self.map_css)
        self.assertNotIn("background: #fff", self.map_css)
        self.assertNotIn("background:#fff", self.map_css)

    def test_search_and_floor_panel_themed(self):
        search = self.map_css.split(".map-search {", 1)[1].split("}", 1)[0]
        self.assertIn("var(--surface-2)", search)
        self.assertIn("var(--text)", search)
        self.assertIn(".floorctl button.on", self.map_css)
        self.assertIn("background: var(--accent)", self.map_css)

    def test_marker_icons_scale_with_zoom(self):
        self.assertIn("function iconScale()", self.engine)
        self.assertIn('map.on("zoomend", refreshMarkerIcons)', self.engine)
        self.assertIn("Math.max(44, w, h)", self.engine)  # 44px tap target (v48)

    def test_bottom_padding_clears_floating_nav(self):
        self.assertIn(
            "body.has-bottom-nav { padding-bottom: "
            "calc(112px + env(safe-area-inset-bottom, 0px)); }",
            self.app_css)

    def test_back_to_top_above_nav_below_drawer(self):
        self.assertIn("bottom: calc(108px", self.app_css)
        self.assertIn("z-index: 45", self.app_css)  # nav 40 < 45 < backdrop 55

    def test_sw_cache_bumped(self):
        self.assertIn('CACHE = "dft-v56"', read("web/sw.js"))


if __name__ == "__main__":
    unittest.main()


class MapUxAdditions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.map_css = read("web/assets/css/map.css")
        cls.engine = read("web/assets/js/map-engine.js")

    def test_clustering_below_zoom_1(self):
        self.assertIn("function buildClusters()", self.engine)
        self.assertIn("map.getZoom() < 1", self.engine)
        self.assertIn("cluster-badge", self.map_css)
        self.assertIn("flyTo", self.engine)  # tap badge expands

    def test_category_chips_replace_layers_panel(self):
        self.assertIn("buildCategoryChips", self.engine)
        self.assertNotIn("L.control.layers", self.engine)
        self.assertIn(".map-chips", self.map_css)
        self.assertIn("aria-pressed", self.engine)

    def test_valuable_only_default_on(self):
        self.assertIn("var valuableOnly = true", self.engine)

    def test_fullscreen_button(self):
        self.assertIn("requestFullscreen", self.engine)
        self.assertIn("map-pseudo-fs", self.map_css)
        self.assertIn("invalidateSize", self.engine)

    def test_search_highlight(self):
        self.assertIn("highlightAt(r[1], r[2])", self.engine)
        self.assertIn(".mk-highlight", self.map_css)


class MusicResume(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app_js = read("web/assets/js/app.js")

    def test_state_persisted_and_restored(self):
        self.assertIn("dft-music-state", self.app_js)
        self.assertIn('window.addEventListener("pagehide", saveMusicState)',
                      self.app_js)
        self.assertIn("readMusicState()", self.app_js)
        self.assertIn("audio.currentTime = st.time", self.app_js)

    def test_autoplay_rejection_keeps_intent(self):
        self.assertIn("armMusicResume", self.app_js)
        self.assertIn('document.addEventListener("pointerdown", resume, true)',
                      self.app_js)

    def test_no_restart_on_toggle(self):
        self.assertNotIn("Restart the playlist from the first track",
                         self.app_js)
