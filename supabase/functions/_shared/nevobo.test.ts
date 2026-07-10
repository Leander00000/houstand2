import { describe, expect, it } from "vitest";
import { parseNevoboFeeds, parseNevoboSource } from "./nevobo";

const programme = `<?xml version="1.0"?><rss><channel><item>
  <guid>https://api.nevobo.nl/wedstrijd/12345</guid>
  <title><![CDATA[Hou Stand XR 3 - Tegenstander 1, 0-0]]></title>
  <pubDate>Sat, 12 Sep 2026 18:00:00 +0200</pubDate>
  <description><![CDATA[Speellocatie: Sporthal Test<br />]]></description>
</item></channel></rss>`;

const results = `<?xml version="1.0"?><rss><channel><item>
  <guid>https://api.nevobo.nl/wedstrijd/12345</guid>
  <title><![CDATA[Hou Stand XR 3 - Tegenstander 1, 3-1]]></title>
  <pubDate>Sat, 12 Sep 2026 18:00:00 +0200</pubDate>
  <description><![CDATA[Setstanden: 25-20, 20-25, 25-19, 25-22<br />]]></description>
</item></channel></rss>`;

describe("Nevobo source parsing", () => {
  it("retains the complete region/category/poule path", () => {
    const source = parseNevoboSource(
      "https://www.volleybal.nl/competitie/poule/regio-zuid/recreanten-randstad/regio-zuid-rrxa-12",
    );
    expect(source.code).toBe(
      "regio-zuid/recreanten-randstad/regio-zuid-rrxa-12",
    );
    expect(source.feedBaseUrl).toBe(
      "https://api.nevobo.nl/export/poule/regio-zuid/recreanten-randstad/regio-zuid-rrxa-12/",
    );
  });

  it("accepts a direct official RSS URL without treating the filename as the code", () => {
    const source = parseNevoboSource(
      "https://api.nevobo.nl/export/poule/regio-zuid/recreanten-randstad/regio-zuid-rrxa-12/programma.rss",
    );
    expect(source.code).toBe(
      "regio-zuid/recreanten-randstad/regio-zuid-rrxa-12",
    );
  });

  it("rejects an ambiguous final slug", () => {
    expect(() => parseNevoboSource("regio-zuid-rrxa-12")).toThrow(/volledige/i);
  });
});

describe("Nevobo RSS parsing", () => {
  it("combines programme and result data without synthesizing dates", () => {
    const parsed = parseNevoboFeeds(programme, results);
    expect(parsed.teams).toEqual(["Hou Stand XR 3", "Tegenstander 1"]);
    expect(parsed.matches).toHaveLength(1);
    expect(parsed.matches[0]).toMatchObject({
      nevoboMatchId: "12345",
      date: "2026-09-12",
      time: "18:00",
      location: "Sporthal Test",
      homeScore: 3,
      awayScore: 1,
    });
    expect(parsed.matches[0].sets).toHaveLength(4);
  });

  it("rejects a valid-looking but empty feed", () => {
    const empty = "<?xml version=\"1.0\"?><rss><channel></channel></rss>";
    expect(() => parseNevoboFeeds(empty, empty)).toThrow(/geen geldige wedstrijden/i);
  });
});
