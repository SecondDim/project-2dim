#!/usr/bin/env bash
# Zero-dependency Ubuntu/Linux bundler for Beat-Circuit.
# Produces standalone dist/index.html and dist/tests.html usable via http:// or file://.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
DIST_DIR="${ROOT_DIR}/dist"

mkdir -p "${DIST_DIR}"

if ! command -v perl >/dev/null 2>&1; then
  echo "Error: 'perl' is required to run scripts/bundle.sh." >&2
  exit 1
fi

perl -e '
use strict;
use warnings;

my ($root_dir, $dist_dir) = @ARGV;

sub read_utf8 {
  my ($rel_path) = @_;
  my $full = "$root_dir/$rel_path";
  open my $fh, "<:raw", $full or die "Cannot read $full: $!";
  local $/;
  my $bytes = <$fh>;
  close $fh;
  utf8::decode($bytes) or die "Invalid UTF-8 in $full";
  $bytes =~ s/\A\x{FEFF}//;
  return $bytes;
}

sub write_utf8 {
  my ($full_path, $text) = @_;
  my $bytes = $text;
  utf8::encode($bytes);
  open my $fh, ">:raw", $full_path or die "Cannot write $full_path: $!";
  print {$fh} $bytes;
  close $fh;
}

sub strip_module_syntax {
  my ($code) = @_;
  $code =~ s/^\s*import\s+(?:[\s\S]*?\s+from\s+)?[\x27"][^\x27"]+[\x27"];?\s*\r?\n?//gms;
  $code =~ s/^export\s+(?=(?:async\s+function|function|class|const|let|var)\b)//gm;
  return $code;
}

sub replace_literal {
  my ($haystack, $needle, $replacement, $label) = @_;
  my $pos = index($haystack, $needle);
  die "Could not find $label" if $pos < 0;
  substr($haystack, $pos, length($needle), $replacement);
  return $haystack;
}

my @module_paths = (
  "src/storage/StorageManager.js",
  "src/circuit/ChipRegistry.js",
  "src/audio/SynthEngine.js",
  "src/audio/BeatScheduler.js",
  "src/combat/Entities.js",
  "src/circuit/CircuitPipeline.js",
  "src/combat/WaveDirector.js",
  "src/combat/CombatWorld.js",
  "src/input/InputController.js",
  "src/render/CanvasRenderer.js",
  "src/ui/OverlayManager.js",
  "src/game/GameEngine.js",
);

my @shared_parts;
for my $rel (@module_paths) {
  my $raw = read_utf8($rel);
  my $stripped = strip_module_syntax($raw);
  push @shared_parts, "// === $rel ===\n$stripped";
}
my $shared_js = join("\n", @shared_parts);

# 1. Build dist/index.html
my $index_html = read_utf8("index.html");
my $css_text   = read_utf8("styles/main.css");
my $main_js    = strip_module_syntax(read_utf8("src/main.js"));

my $bundle_app_js = "(function() {\n\x27use strict\x27;\n$shared_js\n// === src/main.js ===\n$main_js\n})();";

my $bundled_index = $index_html;
$bundled_index = replace_literal(
  $bundled_index,
  q{<link rel="stylesheet" href="styles/main.css" />},
  "<style>\n$css_text\n  </style>",
  "stylesheet link in index.html"
);
$bundled_index = replace_literal(
  $bundled_index,
  q{<script type="module" src="src/main.js"></script>},
  "<script>\n$bundle_app_js\n  </script>",
  "module script tag in index.html"
);

my $out_index = "$dist_dir/index.html";
write_utf8($out_index, $bundled_index);

# 2. Build dist/tests.html
my $tests_html   = read_utf8("tests/runner.html");
my $unit_test_js = strip_module_syntax(read_utf8("tests/unit.test.js"));
my $bundle_tests_js = "(function() {\n\x27use strict\x27;\n$shared_js\n// === tests/unit.test.js ===\n$unit_test_js\nrenderTestReport(document.getElementById(\x27test-root\x27));\n})();";

my $bundled_tests = $tests_html;
if ($bundled_tests =~ /<script type="module">[\s\S]*?<\/script>/) {
  my $start = $-[0];
  my $len   = $+[0] - $-[0];
  substr($bundled_tests, $start, $len, "<script>\n$bundle_tests_js\n  </script>");
} else {
  die "Could not find module script block in tests/runner.html";
}

my $out_tests = "$dist_dir/tests.html";
write_utf8($out_tests, $bundled_tests);

print "Bundled successfully:\n";
print " - $out_index\n";
print " - $out_tests\n";
' "${ROOT_DIR}" "${DIST_DIR}"
