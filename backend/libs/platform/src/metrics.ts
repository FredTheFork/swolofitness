type Labels = Readonly<Record<string, string>>;

interface CounterDefinition {
  readonly kind: 'counter';
  readonly help: string;
  readonly labelNames: readonly string[];
  readonly values: Map<string, { labels: Labels; value: number }>;
}

interface HistogramDefinition {
  readonly kind: 'histogram';
  readonly help: string;
  readonly labelNames: readonly string[];
  readonly buckets: readonly number[];
  readonly values: Map<
    string,
    { labels: Labels; counts: number[]; sum: number; count: number }
  >;
}

type Definition = CounterDefinition | HistogramDefinition;

function labelKey(labelNames: readonly string[], labels: Labels): string {
  return labelNames.map((name) => labels[name] ?? '').join('\u0000');
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
}

function formatLabels(labelNames: readonly string[], labels: Labels): string {
  if (labelNames.length === 0) return '';
  return `{${labelNames.map((name) => `${name}="${escapeLabel(labels[name] ?? '')}"`).join(',')}}`;
}

/**
 * In-process Prometheus registry. It is deliberately small: counters and
 * histograms, rendered at scrape time. A process restart resets it, which the
 * dashboards treat as a counter reset.
 */
export class MetricsRegistry {
  private readonly definitions = new Map<string, Definition>();

  counter(name: string, help: string, labelNames: readonly string[] = []): void {
    if (this.definitions.has(name)) return;
    this.definitions.set(name, { kind: 'counter', help, labelNames, values: new Map() });
  }

  inc(name: string, labels: Labels = {}, amount = 1): void {
    const definition = this.definitions.get(name);
    if (!definition || definition.kind !== 'counter') return;
    const key = labelKey(definition.labelNames, labels);
    const current = definition.values.get(key);
    definition.values.set(key, {
      labels,
      value: (current?.value ?? 0) + amount,
    });
  }

  histogram(
    name: string,
    help: string,
    labelNames: readonly string[] = [],
    buckets: readonly number[] = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  ): void {
    if (this.definitions.has(name)) return;
    this.definitions.set(name, {
      kind: 'histogram',
      help,
      labelNames,
      buckets: [...buckets].sort((a, b) => a - b),
      values: new Map(),
    });
  }

  observe(name: string, labels: Labels, value: number): void {
    const definition = this.definitions.get(name);
    if (!definition || definition.kind !== 'histogram') return;
    const key = labelKey(definition.labelNames, labels);
    let current = definition.values.get(key);
    if (!current) {
      current = {
        labels,
        counts: definition.buckets.map(() => 0),
        sum: 0,
        count: 0,
      };
      definition.values.set(key, current);
    }
    current.sum += value;
    current.count += 1;
    definition.buckets.forEach((bucket, index) => {
      if (value <= bucket) current.counts[index] = (current.counts[index] ?? 0) + 1;
    });
  }

  /** Sets a gauge by rendering a one-sample counter into the output. */
  private readonly gauges = new Map<
    string,
    { help: string; labelNames: readonly string[]; values: Map<string, { labels: Labels; value: number }> }
  >();

  setGauge(
    name: string,
    help: string,
    labels: Labels,
    value: number,
    labelNames: readonly string[] = Object.keys(labels),
  ): void {
    let gauge = this.gauges.get(name);
    if (!gauge) {
      gauge = { help, labelNames, values: new Map() };
      this.gauges.set(name, gauge);
    }
    gauge.values.set(labelKey(gauge.labelNames, labels), { labels, value });
  }

  render(): string {
    const lines: string[] = [];
    for (const [name, definition] of this.definitions) {
      if (definition.kind === 'counter') {
        lines.push(`# HELP ${name} ${definition.help}`, `# TYPE ${name} counter`);
        if (definition.values.size === 0 && definition.labelNames.length === 0) {
          lines.push(`${name} 0`);
        }
        for (const { labels, value } of definition.values.values()) {
          lines.push(`${name}${formatLabels(definition.labelNames, labels)} ${String(value)}`);
        }
      } else {
        lines.push(`# HELP ${name} ${definition.help}`, `# TYPE ${name} histogram`);
        for (const { labels, counts, sum, count } of definition.values.values()) {
          definition.buckets.forEach((bucket, index) => {
            const bucketLabels = { ...labels, le: String(bucket) };
            lines.push(
              `${name}_bucket${formatLabels([...definition.labelNames, 'le'], bucketLabels)} ${String(counts[index] ?? 0)}`,
            );
          });
          const infinite = { ...labels, le: '+Inf' };
          lines.push(
            `${name}_bucket${formatLabels([...definition.labelNames, 'le'], infinite)} ${String(count)}`,
          );
          lines.push(
            `${name}_sum${formatLabels(definition.labelNames, labels)} ${String(sum)}`,
            `${name}_count${formatLabels(definition.labelNames, labels)} ${String(count)}`,
          );
        }
      }
    }
    for (const [name, gauge] of this.gauges) {
      lines.push(`# HELP ${name} ${gauge.help}`, `# TYPE ${name} gauge`);
      for (const { labels, value } of gauge.values.values()) {
        lines.push(`${name}${formatLabels(gauge.labelNames, labels)} ${String(value)}`);
      }
    }
    return `${lines.join('\n')}\n`;
  }
}
