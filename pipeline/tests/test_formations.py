import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parents[1]))
from formations import clock, decode


def kinds(raw):
    return "".join(k + "'" * d for k, d in decode(raw)[2])


def test_hauled_trains_are_decoded_coach_by_coach():
    assert kinds("Re460 AD 2A WRB 3B B(2E/Velo) Bt(2E)Fam") == "L111R2222'F'"
    assert kinds("Re460 AD(2E)2A(2E)BR(2E)3B(2E) Bt(2E)Fam") == "L1'1'1'R'2'2'2'F'"
    assert kinds("Re460/B2E/AS2E/3B4/A4hp/Bpm61V/ Bt4G/V") == "L2'1'222122"
    assert kinds("ÖBB: Afmpz Ampz Arbmpz 4Bmpz Tf1116") == "11R2222L"


def test_unclosed_bracket_in_the_source():
    assert kinds("Apm61 Apm(Pano WRm61 2Bpm61 Bpm61(V)-ERA") == "11R222"


def test_unit_trains_do_not_invent_classes():
    name, length, cars = decode("RABe511-SBZ-L")
    assert (name, length, len(cars), {k for k, _ in cars}) == ("RABe 511", 150.0, 6, {"M"})


def test_rows_without_passenger_coaches_are_ignored():
    assert decode("Re460") is None and decode("Ee3/3") is None and decode("SNCF: ATER") is None


def test_clock_reads_all_three_formats():
    assert clock("07:07:18") == 25638
    assert clock("1 00:12:06") == 726
    assert clock("") is None
