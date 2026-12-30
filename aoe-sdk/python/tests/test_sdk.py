import json
import unittest

from aoe_sdk import (
    AoeApiError,
    AoeClient,
    FIELD_DOCS,
    apogee_altitude_km,
    approximate_altitude_km,
    clean_token,
    extract_list,
    format_field_value,
    get_field_doc,
    infer_type,
    normalize_records,
    orbital_period_minutes,
    parse_dataset_payload,
    perigee_altitude_km,
    summarize_items,
    to_epoch,
    to_omm,
)

RAW_ISS = {
    "OBJECT_NAME": "ISS (ZARYA)",
    "OBJECT_ID": "1998-067A",
    "NORAD_CAT_ID": 25544,
    "EPOCH": "2612280933420000",
    "MEAN_MOTION": 15.5031,
    "MEAN_MOTION_DOT": 0.0000206,
    "ECCENTRICITY": 0.0006,
    "INCLINATION": 51.64,
    "RA_OF_ASC_NODE": 120.5,
    "ARG_OF_PERICENTER": 80.1,
    "MEAN_ANOMALY": 40.2,
    "BSTAR": 0.00012,
    "REV_AT_EPOCH": 45000,
}

RAW_DEBRIS = {
    "OBJECT_NAME": "COSMOS 1408 DEB",
    "NORAD_CAT_ID": 49275,
    "EPOCH": "2026-12-28T09:33:42Z",
    "MEAN_MOTION": 15.1,
    "ECCENTRICITY": 0.01,
    "INCLINATION": 82.5,
}

RAW_RB = {
    "OBJECT_NAME": "CZ-4C R/B",
    "NORAD_CAT_ID": 40001,
    "EPOCH": "2026-12-27T00:00:00Z",
    "MEAN_MOTION": 15.0,
}


class NormalizeTests(unittest.TestCase):
    def test_to_epoch(self):
        self.assertEqual(to_epoch("2612280933420000"), "2026-12-28T09:33:42Z")
        self.assertEqual(to_epoch("261228093342"), "2026-12-28T09:33:42Z")
        self.assertEqual(to_epoch("2026-12-28T09:33:42Z"), "2026-12-28T09:33:42Z")
        self.assertEqual(to_epoch("20261228093342"), "2026-12-28T09:33:42Z")
        self.assertEqual(to_epoch(""), "")

    def test_infer_type(self):
        self.assertEqual(infer_type({"OBJECT_TYPE": "DEBRIS"}, "X")[0], "debris")
        self.assertEqual(infer_type({}, "COSMOS 1408 DEB")[0], "debris")
        self.assertEqual(infer_type({}, "CZ-4C R/B")[0], "rocketBody")
        self.assertEqual(infer_type({}, "ISS (ZARYA)")[0], "payload")

    def test_extract_list(self):
        self.assertEqual(extract_list([1, 2]), [1, 2])
        self.assertEqual(extract_list({"data": {"list": [3]}}), [3])
        self.assertEqual(extract_list({"result": {"rows": [4]}}), [4])
        self.assertEqual(extract_list({"code": 1, "msg": "need login"}), [])

    def test_normalize_records(self):
        items, total, skipped = normalize_records(
            [
                RAW_ISS,
                dict(RAW_ISS, OBJECT_NAME="ISS DUPLICATE"),
                RAW_DEBRIS,
                RAW_RB,
                {"OBJECT_NAME": "BROKEN", "NORAD_CAT_ID": 0},
                None,
                "oops",
            ]
        )
        self.assertEqual(total, 7)
        self.assertEqual(skipped, 3)
        self.assertEqual([item.norad for item in items], [25544, 40001, 49275])
        iss = items[0]
        self.assertEqual(iss.id, "aoe-25544")
        self.assertEqual(iss.type, "payload")
        self.assertEqual(iss.epoch, "2026-12-28T09:33:42Z")
        self.assertEqual(items[1].type, "rocketBody")
        self.assertEqual(items[2].type, "debris")

    def test_catalog(self):
        items, _, _ = normalize_records([RAW_ISS])
        iss = items[0]
        self.assertAlmostEqual(orbital_period_minutes(iss), 92.885, places=2)
        altitude = approximate_altitude_km(iss)
        self.assertTrue(380 < altitude < 430)
        self.assertLess(perigee_altitude_km(iss), altitude)
        self.assertGreater(apogee_altitude_km(iss), altitude)
        omm = to_omm(iss)
        self.assertEqual(omm["OBJECT_NAME"], "ISS (ZARYA)")
        self.assertEqual(omm["NORAD_CAT_ID"], 25544)
        self.assertEqual(omm["RA_OF_ASC_NODE"], 120.5)
        self.assertEqual(omm["BSTAR"], 0.00012)

    def test_summary(self):
        items, _, _ = normalize_records(
            [
                RAW_ISS,
                RAW_DEBRIS,
                RAW_RB,
                dict(RAW_ISS, NORAD_CAT_ID=50000, OBJECT_NAME="STARLINK-1001"),
            ]
        )
        summary = summarize_items(items)
        self.assertEqual(summary.total, 4)
        self.assertEqual(summary.counts, {"payload": 2, "debris": 1, "rocketBody": 1})
        self.assertEqual(summary.starlink_count, 1)
        self.assertEqual(summary.epoch_min, "2026-12-27T00:00:00Z")
        self.assertEqual(summary.epoch_max, "2026-12-28T09:33:42Z")

    def test_parse_dataset_payload(self):
        records, _ = parse_dataset_payload({"items": [RAW_ISS], "meta": {"count": 1}})
        self.assertEqual(len(records), 1)
        records, _ = parse_dataset_payload({"code": 0, "data": [RAW_ISS, RAW_DEBRIS]})
        self.assertEqual(len(records), 2)

    def test_fields(self):
        self.assertEqual(len(FIELD_DOCS), 19)
        self.assertEqual(get_field_doc("inclination")["unit"], "度（°）")
        self.assertIsNone(get_field_doc("not-exist"))
        items, _, _ = normalize_records([RAW_ISS])
        iss = items[0]
        self.assertEqual(format_field_value(iss, "norad"), "25544")
        self.assertEqual(format_field_value(iss, "type"), "卫星载荷")
        self.assertEqual(format_field_value(iss, "inclination"), "51.6400°")
        self.assertEqual(format_field_value(iss, "epoch"), "2026-12-28 09:33:42 UTC")

    def test_clean_token(self):
        self.assertEqual(clean_token("  Bearer abc123  "), "abc123")


class ClientTests(unittest.TestCase):
    def test_list_success_and_progress(self):
        calls = []

        def transport(url, headers, timeout):
            calls.append((url, headers, timeout))
            return 200, json.dumps({"code": 0, "data": [RAW_ISS, RAW_DEBRIS]})

        client = AoeClient(token="Bearer test-token", transport=transport)
        self.assertEqual(
            client.build_list_url({"catId": "25544"}),
            "https://spacemapper.cn/cgi/orbital/aoe/list?channel=KY&format=json&catId=25544",
        )
        stages = []
        result = client.list(on_progress=lambda p: stages.append(p.stage))
        self.assertEqual(
            stages, ["validate", "request", "download", "parse", "normalize", "done"]
        )
        self.assertEqual(len(result.items), 2)
        self.assertEqual(result.meta.count, 2)
        self.assertEqual(result.meta.skipped, 0)
        self.assertEqual(calls[0][1]["Authorization"], "Bearer test-token")

        snapshot = client.snapshot()
        self.assertEqual(snapshot.summary.total, 2)
        self.assertEqual(snapshot.summary.counts["payload"], 1)

        item = client.get_by_norad(25544)
        self.assertEqual(item.name, "ISS (ZARYA)")

    def test_auth_business_and_network_errors(self):
        unauthorized = AoeClient(
            token="bad", transport=lambda url, headers, timeout: (401, "unauthorized")
        )
        with self.assertRaises(AoeApiError) as ctx:
            unauthorized.list()
        self.assertEqual(ctx.exception.status, 401)
        self.assertIn("鉴权失败", ctx.exception.message)
        self.assertTrue(ctx.exception.hint)

        business = AoeClient(
            token="token",
            transport=lambda url, headers, timeout: (
                200,
                json.dumps({"code": 1, "msg": "need login"}),
            ),
        )
        with self.assertRaises(AoeApiError) as ctx:
            business.list()
        self.assertIn("need login", ctx.exception.message)

        def failing_transport(url, headers, timeout):
            raise OSError("network down")

        offline = AoeClient(token="token", transport=failing_transport)
        with self.assertRaises(AoeApiError) as ctx:
            offline.list()
        self.assertIn("无法连接", ctx.exception.message)

    def test_connection(self):
        ok_client = AoeClient(
            token="token",
            transport=lambda url, headers, timeout: (200, json.dumps({"data": [RAW_ISS]})),
        )
        ok = ok_client.test_connection()
        self.assertTrue(ok.ok)
        self.assertEqual(ok.item_count, 1)

        bad_client = AoeClient(
            token="token", transport=lambda url, headers, timeout: (403, "forbidden")
        )
        bad = bad_client.test_connection()
        self.assertFalse(bad.ok)
        self.assertIn("鉴权失败", bad.message)


if __name__ == "__main__":
    unittest.main()
