import express from "express";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5173;
const SERVICE_KEY = process.env.DATA_GO_KR_SERVICE_KEY;

if (!SERVICE_KEY) {
  console.warn("Missing DATA_GO_KR_SERVICE_KEY in environment.");
}

app.use(express.static("public"));

app.get("/api/departures", async (req, res) => {
  const searchday = req.query.searchday || "20260222";
  const from_time = req.query.from_time || "0000";
  const to_time = req.query.to_time || "2359";
  const pageNo = req.query.pageNo || "1";
  const numOfRows = req.query.numOfRows || "100";
  const type = "json";

  if (!SERVICE_KEY) {
    return res.status(500).json({
      error: "Missing DATA_GO_KR_SERVICE_KEY",
      detail: "Set it in .env or your shell environment."
    });
  }

  const endpoint = new URL(
    "https://apis.data.go.kr/B551177/StatusOfPassengerFlightsDeOdp/getPassengerDeparturesDeOdp"
  );

  endpoint.searchParams.set("serviceKey", SERVICE_KEY);
  endpoint.searchParams.set("pageNo", pageNo);
  endpoint.searchParams.set("numOfRows", numOfRows);
  endpoint.searchParams.set("type", type);
  endpoint.searchParams.set("searchday", searchday);
  endpoint.searchParams.set("from_time", from_time);
  endpoint.searchParams.set("to_time", to_time);

  try {
    const response = await fetch(endpoint);
    if (!response.ok) {
      const text = await response.text();
      return res.status(response.status).json({ error: "API request failed", detail: text });
    }
    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: "Network error", detail: error?.message || String(error) });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
