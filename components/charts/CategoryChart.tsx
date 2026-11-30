"use client";

import { useEffect, useRef } from "react";
import Chart from "chart.js/auto";
import type { ShopData } from "@/lib/types";

const COLORS = [
  "#3b82f6",
  "#8b5cf6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#64748b",
  "#06b6d4",
  "#ec4899",
];

export function CategoryChart({
  sales,
  products,
}: {
  sales: ShopData["sales"];
  products: ShopData["products"];
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hasCompletedSales = sales.some((sale) => sale.status === "completed");

  useEffect(() => {
    if (!canvasRef.current) return;

    const productMap = new Map(products.map((product) => [product.id, product]));
    const totals = new Map<string, number>();

    sales
      .filter((sale) => sale.status === "completed")
      .forEach((sale) => {
        const category =
          (sale.productId != null
            ? productMap.get(sale.productId)?.category
            : undefined) ?? "Uncategorized";
        totals.set(category, (totals.get(category) ?? 0) + sale.total);
      });

    const labels = [...totals.keys()];
    if (!labels.length) return;

    const chart = new Chart(canvasRef.current, {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            data: labels.map((label) => totals.get(label) ?? 0),
            backgroundColor: labels.map(
              (_, index) => COLORS[index % COLORS.length],
            ),
            borderColor: "#0f172a",
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              boxWidth: 12,
              padding: 15,
              color: "#cbd5e1",
              font: { family: "Inter, sans-serif", size: 12 },
            },
          },
          tooltip: {
            backgroundColor: "#0f172a",
            titleColor: "#f8fafc",
            bodyColor: "#cbd5e1",
            borderColor: "#1e293b",
            borderWidth: 1,
            padding: 10,
            cornerRadius: 8,
          },
        },
        cutout: "65%",
      },
    });

    return () => chart.destroy();
  }, [sales, products]);

  if (!hasCompletedSales) {
    return (
      <div className="relative h-72 flex items-center justify-center text-sm text-slate-400">
        No completed sales yet
      </div>
    );
  }

  return (
    <div className="relative h-72">
      <canvas ref={canvasRef} />
    </div>
  );
}
