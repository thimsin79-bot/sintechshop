"use client";

import { useEffect, useRef } from "react";
import Chart from "chart.js/auto";
import type { ShopData } from "@/lib/types";

export function SalesChart({ sales }: { sales: ShopData["sales"] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hasCompletedSales = sales.some((sale) => sale.status === "completed");

  useEffect(() => {
    if (!canvasRef.current) return;

    const recent = sales
      .filter((sale) => sale.status === "completed")
      .slice(0, 7)
      .reverse();

    if (!recent.length) return;

    const chart = new Chart(canvasRef.current, {
      type: "line",
      data: {
        labels: recent.map((sale) => sale.id),
        datasets: [
          {
            label: "Sales ($)",
            data: recent.map((sale) => sale.total),
            borderColor: "#3b82f6",
            backgroundColor: "rgba(59, 130, 246, 0.15)",
            fill: true,
            tension: 0.4,
            pointBackgroundColor: "#3b82f6",
            pointBorderColor: "#1d4ed8",
            pointRadius: 4,
            pointHoverRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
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
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: "rgba(255, 255, 255, 0.08)" },
            ticks: {
              color: "#94a3b8",
              callback: (value) => "$" + value,
            },
          },
          x: {
            grid: { display: false },
            ticks: { color: "#94a3b8" },
          },
        },
      },
    });

    return () => chart.destroy();
  }, [sales]);

  if (!hasCompletedSales) {
    return (
      <div className="relative h-64 flex items-center justify-center text-sm text-slate-400">
        No completed sales yet
      </div>
    );
  }

  return (
    <div className="relative h-64">
      <canvas ref={canvasRef} />
    </div>
  );
}
