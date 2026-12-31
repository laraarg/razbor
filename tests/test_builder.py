"""Tests for the builder's rules, using tiny made-up entries. Fast; no downloads."""
import json
import unittest
from pathlib import Path

from builder import openrussian, wiktionary
from builder.frequency import add_counts
from builder.lexeme import Lexeme
from builder.merge import merge
from builder.shards import split
from builder.text import clean, clean_phrase, normalize, stress_known


def lexeme(lemma, pos="noun", source="wiktionary", forms=(), meanings=("x",)):
    result = Lexeme(lemma, pos, source, list(meanings), has_table=bool(forms))
    for form in forms:
        result.add_form(form, "genitive")
    return result


class TextTest(unittest.TestCase):
    def test_normalize_matches_shared_cases(self):
        cases = json.loads(Path(__file__).with_name("normalize-cases.json").read_text("utf-8"))
        for word, expected in cases:
            self.assertEqual(normalize(word), expected)

    def test_clean(self):
        self.assertEqual(clean("го́д"), "год")
        self.assertEqual(clean("челове́ки^*"), "челове́ки")
        for not_modern_russian in ("за́мокъ", "Москвѣ́", "zámok", "бу́ду чита́ть", "-", ""):
            self.assertIsNone(clean(not_modern_russian))

    def test_clean_phrase(self):
        self.assertEqual(clean_phrase("добро́ пожа́ловать!"), "добро́ пожа́ловать")
        self.assertIsNone(clean_phrase("добро́"))
        self.assertIsNone(clean_phrase("как OK"))

    def test_stress_known(self):
        self.assertTrue(all(map(stress_known, ("год", "замо́к", "самолёт"))))
        self.assertFalse(stress_known("замок"))


class WiktionaryTest(unittest.TestCase):
    @staticmethod
    def cell(form, *tags):
        return {"form": form, "tags": list(tags), "source": "declension"}

    def test_old_spelling_and_pronoun_chart_are_ignored(self):
        tables = [
            {"template": "ru-noun-table", "cells": [self.cell("ру́ки", "nominative", "plural")]},
            {"template": "ru-noun-table", "cells": [self.cell("ру́ки", "dated", "genitive")]},
            {"template": "g", "cells": [self.cell("тебя́", "genitive")]},
        ]
        self.assertEqual(wiktionary.modern_table(tables), [("ру́ки", "nominative plural")])

    def test_diminutive_is_not_a_form(self):
        head = [{"form": "ру́чка", "tags": ["diminutive"]},
                {"form": "(по)краси́вее", "tags": ["comparative"]}]
        self.assertEqual(list(wiktionary.head_forms(head, "adj", True)),
                         [("краси́вее", "comparative"), ("покраси́вее", "comparative")])

    def test_both_stresses_are_kept(self):
        entry = {"word": "добро", "pos": "adv", "senses": [{"glosses": ["kindly"]}],
                 "head_templates": [{"expansion": "добро́ or до́бро • (dobró or dóbro)"}]}
        word, _ = wiktionary.read_entry(json.dumps(entry))
        self.assertEqual(list(word[0].forms), ["добро́", "до́бро"])

    def test_pointer_is_attached_or_kept(self):
        he = lexeme("он", "pron")
        words = [he]
        sense = {"glosses": ["genitive of он"], "tags": ["genitive"], "form_of": [{"word": "он"}]}
        lost = {"glosses": ["genitive of икс"], "tags": ["genitive"], "form_of": [{"word": "икс"}]}
        orphans = wiktionary.attach_pointers(
            words, [("него́", "pron", [sense], []), ("и́кса", "noun", [lost], [])])
        self.assertEqual(he.forms, {"него́": ["genitive"]})
        self.assertEqual(orphans, 1)
        self.assertEqual(words[-1].meanings, ["genitive of икс"])


class FrequencyTest(unittest.TestCase):
    def test_counts_by_part_of_speech(self):
        words = [lexeme("стать", "verb"), lexeme("стать", "noun"), lexeme("весь", "det")]
        add_counts(words, {("стать", "verb"): 9, ("весь", "det"): 2, ("весь", "pron"): 3} | {
            ("стать", "noun"): 0})
        self.assertEqual([word.seen for word in words], [9, 0, 5])


class OpenRussianTest(unittest.TestCase):
    def test_column_labels(self):
        self.assertEqual(openrussian.column_label("decl_m_gen", ""), "genitive masculine")
        self.assertEqual(openrussian.column_label("presfut_sg1", "perfective"),
                         "future first-person singular")

    def test_cell_with_two_forms(self):
        self.assertEqual(list(openrussian.cell_forms("то'й, то'ю")), ["той", "то́ю"])


class MergeTest(unittest.TestCase):
    def test_stress_conflict_keeps_wiktionary_and_is_reported(self):
        words, _, conflicts = merge([lexeme("шки́пер")], [lexeme("шкипе́р", source="openrussian")])
        self.assertEqual([w.lemma for w in words], ["шки́пер"])
        self.assertEqual(conflicts, [("noun", "шкипе́р", ["шки́пер"])])

    def test_new_word_is_added_and_missing_table_filled(self):
        words, _, _ = merge([lexeme("кни́га")], [lexeme("кни́га", forms=["кни́ги"]), lexeme("роси́нка")])
        self.assertEqual([w.lemma for w in words], ["кни́га", "роси́нка"])
        self.assertIn("кни́ги", words[0].forms)

    def test_unstressed_copy_is_dropped(self):
        word = lexeme("собра́ться", "verb", forms=["собрались", "собрали́сь", "собрал"])
        word.drop_unstressed_copies()
        self.assertEqual(list(word.forms), ["собрали́сь", "собрал"])


class ShardTest(unittest.TestCase):
    def test_big_group_is_split_and_nothing_is_lost(self):
        big = "x" * 200_000
        shards = {}
        split("", [("1" + big, {"по"}), ("2" + big, {"пол", "идти"}), ("3", {"пот"})], shards)
        self.assertEqual({k: [t[0] for t in v] for k, v in shards.items()},
                         {"по": ["1"], "пол": ["2"], "пот": ["3"], "ид": ["2"]})


if __name__ == "__main__":
    unittest.main()
