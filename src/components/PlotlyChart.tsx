import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { Download } from 'lucide-react';

interface PlotlyChartProps {
  traces: Record<string, unknown>[];
  layout: Record<string, unknown>;
  filename?: string;
  height?: number;
}

export function PlotlyChart({
  traces,
  layout,
  filename = 'datasage-chart',
  height = 440,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mergedLayout = {
      ...layout,
      autosize: true,
      height,
    };

    Plotly.newPlot(el, traces as Plotly.Data[], mergedLayout as Partial<Plotly.Layout>, {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ['lasso2d', 'select2d'],
    });

    const observer = new ResizeObserver(() => {
      if (containerRef.current) {
        Plotly.Plots.resize(containerRef.current);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      Plotly.purge(el);
    };
  }, [traces, layout, height]);

  const handleDownload = (format: 'png' | 'svg') => {
    if (!containerRef.current) return;
    Plotly.downloadImage(containerRef.current, {
      format,
      filename,
      width: 1200,
      height: 700,
    });
  };

  return (
    <div className="relative">
      <div className="flex items-center justify-end gap-2 mb-2">
        <button
          type="button"
          onClick={() => handleDownload('png')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download PNG
        </button>
        <button
          type="button"
          onClick={() => handleDownload('svg')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download SVG
        </button>
      </div>
      <div ref={containerRef} className="w-full" style={{ minHeight: `${height}px` }} />
    </div>
  );
}
