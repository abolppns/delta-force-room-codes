"""Category 3 regression tests: issues #16, #21, #22, #37."""
import sys
import unittest
from pathlib import Path
from unittest import mock
import urllib.error

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.core.config import _parse_block, _read_lines  # noqa: E402
from scripts.core.html import TreeParser  # noqa: E402
from scripts.core.http import PoliteFetcher, FetchError  # noqa: E402
from scripts.adapters.aimsector import AimSectorAdapter  # noqa: E402
from scripts.adapters.deltaforcetools import DeltaforceToolsAdapter  # noqa: E402
from scripts.adapters.senseos import SenseosAdapter  # noqa: E402


class TestValidatorDecoupled(unittest.TestCase):
    def test_core_validate_does_not_reference_tests_dir(self):
        src = (ROOT / "scripts/core/validate.py").read_text(encoding="utf-8")
        self.assertNotIn('"tests"', src)
        self.assertTrue((ROOT / "scripts/core/jsonschema_check.py").exists())


class TestConfigUrlScalar(unittest.TestCase):
    def test_url_in_block_scalar(self):
        lines = _read_lines("note: >\n  See https://example.com/page for details\n")
        data, _ = _parse_block(lines, 0, 0)
        self.assertEqual(data["note"], "See https://example.com/page for details")


class TestHttpRetry(unittest.TestCase):
    def _fetcher(self):
        return PoliteFetcher("Test/1.0", retries=2, delay=0)

    def test_no_sleep_after_last_attempt(self):
        f = self._fetcher()
        err = urllib.error.URLError("down")
        with mock.patch("urllib.request.urlopen", side_effect=err), \
                mock.patch("scripts.core.http.time.sleep") as sleep:
            with self.assertRaises(FetchError):
                f.fetch("https://example.com/")
        # 3 attempts, sleeps only between them (2), never after the last.
        self.assertEqual(sleep.call_count, 2)

    def test_retry_after_respected(self):
        f = self._fetcher()
        headers = {"Retry-After": "7"}
        err = urllib.error.HTTPError("https://example.com/", 429, "slow", headers, None)
        ok = mock.MagicMock()
        ok.__enter__.return_value.status = 200
        ok.__enter__.return_value.read.return_value = b"ok"
        with mock.patch("urllib.request.urlopen", side_effect=[err, ok]), \
                mock.patch("scripts.core.http.time.sleep") as sleep:
            self.assertEqual(f.fetch("https://example.com/"), b"ok")
        self.assertIn(mock.call(7), sleep.call_args_list)


class _Collect(TreeParser):
    def __init__(self):
        super().__init__()
        self.opens = []
        self.texts = []

    def on_open(self, tag, attrs):
        self.opens.append((tag, attrs))

    def on_text(self, data):
        self.texts.append(data.strip())


class TestHtmlCleanup(unittest.TestCase):
    def test_duplicate_attr_first_wins(self):
        p = _Collect()
        p.feed('<a href="x" href="y">t</a>')
        self.assertEqual(p.opens[0][1]["href"], "x")

    def test_script_style_text_suppressed(self):
        p = _Collect()
        p.feed("<script>1234</script><style>.a{}</style><p>hello</p>")
        self.assertEqual(p.texts, ["hello"])


class TestAdapterCleanup(unittest.TestCase):
    def test_aimsector_nested_section(self):
        html = ('<section id="door-0"><h2>Zero Dam — door code</h2>'
                '<section><p>inner</p></section>'
                '<p class="font-mono">0713</p></section>'
                '<time datetime="2026-12-10T02:29:01Z"></time>')
        codes, _ = AimSectorAdapter.__new__(AimSectorAdapter).parse(html.encode())
        self.assertEqual(codes.get("Zero Dam"), "0713")

    def test_deltaforcetools_scoped_code_beats_stray_number(self):
        html = ('<div data-track-module="daily_codes" '
                'data-track-prop="{&quot;card_name&quot;:&quot;Dam&quot;}">'
                '<div>1299</div><div class="font-din text-3xl">0713</div>'
                '<div>2026/12/10</div></div>')
        codes, _ = DeltaforceToolsAdapter.__new__(DeltaforceToolsAdapter).parse(html.encode())
        self.assertEqual(codes.get("Zero Dam"), "0713")

    def test_senseos_stray_label_no_ghost(self):
        html = '<span class="dbt-chip">stray</span><h3 class="dbt-flabel">x</h3>'
        builds, _ = SenseosAdapter.__new__(SenseosAdapter).parse_builds(html.encode())
        self.assertEqual(builds, [])


if __name__ == "__main__":
    unittest.main()
