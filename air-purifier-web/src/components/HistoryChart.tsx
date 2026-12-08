'use client';

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { TelemetryHistoryPoint } from '@/types/purifier';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface HistoryChartProps {
  points: TelemetryHistoryPoint[];
}

export default function HistoryChart({ points }: HistoryChartProps) {
  const data = {
    labels: points.map((p) => p.waktu),
    datasets: [
      {
        label: 'Kadar Debu (µg/m³)',
        data: points.map((p) => p.debu_ugm3),
        borderColor: '#0b1f3a',
        backgroundColor: 'rgba(11, 31, 58, 0.1)',
        tension: 0.35,
        fill: true,
      },
      {
        label: 'Suhu (°C)',
        data: points.map((p) => p.suhu_c),
        borderColor: '#2575fc',
        backgroundColor: 'transparent',
        tension: 0.35,
      },
      {
        label: 'Kelembapan (%)',
        data: points.map((p) => p.rh_persen),
        borderColor: '#059669',
        backgroundColor: 'transparent',
        tension: 0.35,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top' as const,
      },
    },
    scales: {
      y: {
        beginAtZero: true,
      },
    },
  };

  return (
    <div className="h-72 sm:h-80 w-full">
      <Line data={data} options={options} />
    </div>
  );
}