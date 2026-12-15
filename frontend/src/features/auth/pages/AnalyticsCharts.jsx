import { useEffect, useId, useRef, useState } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import { chartScale, chartNumber, shortNumber } from './analyticsChartData';

function EmptyChart({ message }) {
  return <div className="analytics-empty"><BarChart3 size={28} strokeWidth={1.3}/><strong>Chưa có dữ liệu</strong><span>{message}</span></div>;
}

export function ColumnChart({ rows, label, shortLabel = label, value, display, unit, empty, fractional = false, title }) {
  const ref = useRef(null);
  const id = useId();
  const [width, setWidth] = useState(560);
  const [selected, setSelected] = useState(null);
  useEffect(() => {
    const observer = new ResizeObserver(entries => setWidth(Math.max(240, entries[0].contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => setSelected(null), [rows]);
  const values = rows.map(value);
  const { top, ticks } = chartScale(values, fractional);
  const height = 252, left = 37, right = 12, bottom = 33, chartTop = 23;
  const plotWidth = width - left - right, plotHeight = height - bottom - chartTop;
  const slot = plotWidth / Math.max(1, rows.length);
  const barWidth = Math.max(.5, Math.min(32, slot * .6));
  const peak = values.indexOf(Math.max(...values));
  const stride = rows.length <= 7 ? 1 : Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(plotWidth / 47))));
  const active = selected == null ? null : rows[selected];
  const x = selected == null ? 0 : left + (selected + .5) * slot;
  function move(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape') setSelected(null);
    else if (event.key === 'Home') setSelected(0);
    else if (event.key === 'End') setSelected(rows.length - 1);
    else setSelected(current => Math.max(0, Math.min(rows.length - 1, (current ?? peak) + (event.key === 'ArrowRight' ? 1 : -1))));
  }
  return <div className="analytics-column-chart" ref={ref}>
    {values.some(number => number > 0) ? <>
      <div className="analytics-axis-unit">{unit}</div>
      <div className="analytics-chart-canvas" onMouseLeave={() => setSelected(null)}>
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} tabIndex="0" role="group" aria-describedby={active ? id : undefined} aria-label={`${title}. Dùng phím trái, phải để xem số liệu; hoặc mở bảng dữ liệu bên dưới.`} onKeyDown={move} onFocus={() => setSelected(current => current ?? peak)} onBlur={() => setSelected(null)}>
          {ticks.map(tick => {
            const y = height - bottom - tick / top * plotHeight;
            return <g key={tick} aria-hidden="true"><line x1={left} x2={width - right} y1={y} y2={y} className={tick === 0 ? 'analytics-axis-line' : 'analytics-grid-line'}/><text x={left - 9} y={y + 4} textAnchor="end" className="analytics-tick-label">{chartNumber(tick)}</text></g>;
          })}
          {rows.map((row, index) => {
            const barHeight = Math.max(0, value(row)) / top * plotHeight;
            const center = left + (index + .5) * slot;
            return <g key={label(row)} aria-hidden="true">
              {selected === index && <rect x={left + index * slot} y={chartTop} width={slot} height={plotHeight} className="analytics-column-selection"/>}
              <rect x={center - barWidth / 2} y={height - bottom - barHeight} width={barWidth} height={barHeight} rx={Math.min(2, barWidth / 4)} className={`analytics-column${index === peak ? ' is-peak' : ''}${index === selected ? ' is-hovered' : ''}`}/>
              {index % stride === 0 && <text x={center} y={height - 10} textAnchor="middle" className="analytics-tick-label">{shortLabel(row)}</text>}
              <rect x={left + index * slot} y={chartTop} width={slot} height={plotHeight + bottom} fill="transparent" onMouseEnter={() => setSelected(index)} onClick={() => setSelected(index)}/>
            </g>;
          })}
        </svg>
        {active && <div className="analytics-chart-tooltip" role="status" id={id} style={{ left: `${Math.max(0, Math.min(width - Math.min(178, width), x - 89))}px` }}><span>{label(active)}</span><strong>{display(active)}</strong></div>}
      </div>
      <div className="analytics-chart-legend"><span/><span>{unit}</span><i/><span>Cao nhất trong kỳ</span></div>
    </> : <EmptyChart message={empty}/>}
    {rows.length > 0 && <details className="analytics-data-details"><summary>Xem bảng dữ liệu <ChevronDown size={14}/></summary><table><caption className="analytics-sr-only">{title}</caption><thead><tr><th scope="col">Thời gian</th><th scope="col">{unit}</th></tr></thead><tbody>{rows.map(row => <tr key={label(row)}><th scope="row">{label(row)}</th><td>{display(row)}</td></tr>)}</tbody></table></details>}
  </div>;
}

export function ProductChart({ rows, value, display, unit, empty }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [rows]);
  const positive = rows.filter(row => value(row) > 0);
  if (!positive.length) return <EmptyChart message={empty}/>;
  const visible = expanded ? positive : positive.slice(0, 5);
  const { top, ticks } = chartScale(positive.map(value));
  return <div className="analytics-product-chart">
    <div className="analytics-product-axis"><span>Sản phẩm</span><div>{ticks.map(tick => <span key={tick} style={{ left: `${tick / top * 100}%` }}>{shortNumber(tick)}</span>)}</div><span>{unit}</span></div>
    <div className="analytics-product-rows">{visible.map((row, index) => <div className="analytics-product-row" key={row.productId}>
      <span className="analytics-product-name">{row.productName}</span>
      <div className="analytics-product-plot">{ticks.map(tick => <i key={tick} style={{ left: `${tick / top * 100}%` }} aria-hidden="true"/>)}<div style={{ width: `${value(row) / top * 100}%` }} className={index === 0 ? 'is-peak' : ''}/></div>
      <strong>{display(row)}</strong>
    </div>)}</div>
    {positive.length > 5 && <button type="button" className="analytics-expand" aria-expanded={expanded} onClick={() => setExpanded(current => !current)}>{expanded ? 'Thu gọn' : `Xem tất cả ${positive.length} sản phẩm`}<ChevronDown size={14}/></button>}
  </div>;
}
