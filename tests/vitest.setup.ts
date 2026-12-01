import "@testing-library/jest-dom/vitest";

// 日付の集計はブラウザのタイムゾーンに依存するため、テストは日本時間で固定する
process.env.TZ = "Asia/Tokyo";
