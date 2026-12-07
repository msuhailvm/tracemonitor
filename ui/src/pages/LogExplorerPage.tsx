import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { apiClient } from "../api/client";
import { EventVolumeHistogram } from "../components/EventVolumeHistogram";
import { LogDetailDrawer } from "../components/LogDetailDrawer";
import type { LogSummaryDto } from "../types/telemetry";

const TIME_PRESETS = [
  { label: "Last 15m", minutes: 15 },
  { label: "Last 1h", minutes: 60 },
  { label: "Last 6h", minutes: 360 },
  { label: "Last 24h", minutes: 1440 },
  { label: "Last 7d", minutes: 10080 },
  { label: "All Time", minutes: 0 },
];

const REFRESH_OPTIONS = [
  { label: "Off", ms: 0 },
  { label: "5s", ms: 5000 },
  { label: "15s", ms: 15000 },
  { label: "30s", ms: 30000 },
];

const LEVELS = ["Critical", "Error", "Warning", "Information", "Debug"];
const EVENT_TYPES = [
  "Request",
  "OutgoingHttp",
  "Exception",
  "Log",
  "Lifecycle",
];
const STATUS_BUCKETS = ["2xx", "4xx", "5xx"];

export function LogExplorerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const initialAppIds = searchParams.get("appId")
    ? searchParams.get("appId")!.split(",").filter(Boolean)
    : [];
  const initialLevels = searchParams.get("level")
    ? searchParams.get("level")!.split(",").filter(Boolean)
    : [];
  const initialEventTypes = searchParams.get("eventType")
    ? searchParams.get("eventType")!.split(",").filter(Boolean)
    : [];
  const initialFrom = searchParams.get("from");
  const initialTo = searchParams.get("to");

  const [searchInput, setSearchInput] = useState(initialQ);
  const [submittedQuery, setSubmittedQuery] = useState(initialQ);
  const [selectedAppIds, setSelectedAppIds] = useState<string[]>(initialAppIds);
  const [selectedLevels, setSelectedLevels] = useState<string[]>(initialLevels);
  const [selectedEventTypes, setSelectedEventTypes] =
    useState<string[]>(initialEventTypes);
  const [statusRange, setStatusRange] = useState<string>(
    searchParams.get("statusRange") ?? "",
  );
  const [timeMinutes, setTimeMinutes] = useState<number>(1440);
  const [customRange, setCustomRange] = useState<{
    from: string;
    to: string;
  } | null>(
    initialFrom && initialTo ? { from: initialFrom, to: initialTo } : null,
  );
  const [refreshMs, setRefreshMs] = useState<number>(0);
  const [page, setPage] = useState(1);
  const [selectedLogId, setSelectedLogId] = useState<number | null>(null);
  const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());

  // Clear one-shot drill-down query params after hydrating state so manual edits don't feel stuck
  useEffect(() => {
    if (searchParams.toString().length > 0) {
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: apps = [] } = useQuery({
    queryKey: ["applications"],
    queryFn: apiClient.getApplications,
    staleTime: 60_000,
  });

  const { fromIso, toIso } = useMemo(() => {
    if (customRange) {
      return { fromIso: customRange.from, toIso: customRange.to };
    }
    if (timeMinutes === 0) return { fromIso: undefined, toIso: undefined };
    return {
      fromIso: new Date(Date.now() - timeMinutes * 60_000).toISOString(),
      toIso: undefined,
    };
  }, [
    customRange,
    timeMinutes,
    page,
    submittedQuery,
    selectedAppIds,
    selectedLevels,
    selectedEventTypes,
    statusRange,
  ]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      "logs",
      submittedQuery,
      selectedAppIds,
      selectedLevels,
      selectedEventTypes,
      statusRange,
      timeMinutes,
      customRange?.from ?? null,
      customRange?.to ?? null,
      page,
    ],
    queryFn: () =>
      apiClient.searchLogs({
        q: submittedQuery || undefined,
        applicationIds: selectedAppIds.length ? selectedAppIds : undefined,
        levels: selectedLevels.length ? selectedLevels : undefined,
        eventTypes: selectedEventTypes.length ? selectedEventTypes : undefined,
        statusRange: statusRange || undefined,
        from: fromIso,
        to: toIso,
        page,
        pageSize: 50,
      }),
    refetchInterval: refreshMs > 0 && !customRange ? refreshMs : false,
  });

  const {
    data: volumeData,
    isLoading: isVolumeLoading,
    refetch: refetchVolume,
  } = useQuery({
    queryKey: [
      "logs-volume",
      submittedQuery,
      selectedAppIds,
      selectedLevels,
      selectedEventTypes,
      statusRange,
      timeMinutes,
      customRange?.from ?? null,
      customRange?.to ?? null,
    ],
    queryFn: () =>
      apiClient.getVolumeAnalytics({
        q: submittedQuery || undefined,
        applicationIds: selectedAppIds.length ? selectedAppIds : undefined,
        levels: selectedLevels.length ? selectedLevels : undefined,
        eventTypes: selectedEventTypes.length ? selectedEventTypes : undefined,
        statusRange: statusRange || undefined,
        from: fromIso,
        to: toIso,
        groupBy: "level",
      }),
    refetchInterval: refreshMs > 0 && !customRange ? refreshMs : false,
  });

  const handleRefresh = () => {
    refetch();
    refetchVolume();
  };

  const handleZoomRange = (from: string, to: string) => {
    setCustomRange({ from, to });
    setPage(1);
  };

  const handleResetZoom = () => {
    setCustomRange(null);
    setPage(1);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSubmittedQuery(searchInput.trim());
  };

  const toggleItem = (
    list: string[],
    value: string,
    setter: (v: string[]) => void,
  ) => {
    setPage(1);
    setter(
      list.includes(value) ? list.filter((x) => x !== value) : [...list, value],
    );
  };

  const clearAllFilters = () => {
    setSearchInput("");
    setSubmittedQuery("");
    setSelectedAppIds([]);
    setSelectedLevels([]);
    setSelectedEventTypes([]);
    setStatusRange("");
    setCustomRange(null);
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(submittedQuery) ||
    selectedAppIds.length > 0 ||
    selectedLevels.length > 0 ||
    selectedEventTypes.length > 0 ||
    Boolean(statusRange) ||
    Boolean(customRange);

  const totalPages = data
    ? Math.max(1, Math.ceil(data.totalCount / data.pageSize))
    : 1;

  useEffect(() => {
    const items = data?.items ?? [];

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "Escape") {
        if (selectedLogId !== null) {
          e.preventDefault();
          setSelectedLogId(null);
        }
        return;
      }

      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (items.length === 0) return;

      e.preventDefault();
      const currentIndex =
        selectedLogId !== null
          ? items.findIndex((item) => item.id === selectedLogId)
          : -1;

      let nextIndex: number;
      if (e.key === "ArrowDown") {
        nextIndex =
          currentIndex === -1
            ? 0
            : Math.min(items.length - 1, currentIndex + 1);
      } else {
        nextIndex =
          currentIndex === -1
            ? items.length - 1
            : Math.max(0, currentIndex - 1);
      }

      const nextId = items[nextIndex].id;
      setSelectedLogId(nextId);
      rowRefs.current.get(nextId)?.scrollIntoView({ block: "nearest" });
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [data?.items, selectedLogId]);

  return (
    <div className="h-[calc(100vh-3.5rem)] flex flex-col overflow-hidden">
      {/* Top Search & Controls Bar */}
      <div className="border-b border-slate-800 bg-slate-900/50 px-4 py-3 flex flex-wrap items-center gap-3">
        <form
          onSubmit={handleSearchSubmit}
          className="flex-1 min-w-[260px] flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder='Search logs... e.g. status:500 level:Error type:OutgoingHttp "timeout"'
              className="w-full bg-slate-950 border border-slate-700 rounded-md pl-9 pr-8 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSubmittedQuery("");
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2 rounded-md transition-colors cursor-pointer"
          >
            Search
          </button>
        </form>

        {/* Time Range */}
        <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-xs">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={customRange ? -1 : timeMinutes}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (val >= 0) {
                setCustomRange(null);
                setTimeMinutes(val);
                setPage(1);
              }
            }}
            className="bg-transparent text-slate-200 focus:outline-none cursor-pointer"
          >
            {customRange && (
              <option value={-1} className="bg-slate-900">
                Custom Zoom
              </option>
            )}
            {TIME_PRESETS.map((p) => (
              <option key={p.label} value={p.minutes} className="bg-slate-900">
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {/* Auto Refresh */}
        <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-xs">
          <span className="text-slate-400">Auto:</span>
          <select
            value={refreshMs}
            onChange={(e) => setRefreshMs(Number(e.target.value))}
            className="bg-transparent text-slate-200 focus:outline-none cursor-pointer"
          >
            {REFRESH_OPTIONS.map((r) => (
              <option key={r.label} value={r.ms} className="bg-slate-900">
                {r.label}
              </option>
            ))}
          </select>
        </div>

        {/* Manual Refresh */}
        <button
          onClick={handleRefresh}
          className="p-2 rounded-md bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-300 cursor-pointer"
          title="Refresh now"
        >
          <RefreshCw
            className={`w-4 h-4 ${isFetching ? "animate-spin text-emerald-400" : ""}`}
          />
        </button>
      </div>

      {/* Main Split: Facet Sidebar + Log Stream */}
      <div className="flex-1 flex min-h-0">
        {/* Left Facet Sidebar */}
        <aside className="w-64 shrink-0 border-r border-slate-800 bg-slate-900/30 p-5 space-y-6 overflow-y-auto hidden md:block text-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
              <Filter className="w-4 h-4" />
              Facets
            </div>
            {hasActiveFilters && (
              <button
                onClick={clearAllFilters}
                className="text-xs text-emerald-400 hover:underline cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          {/* Applications */}
          <FacetGroup title="Applications">
            {apps.length === 0 ? (
              <p className="text-sm text-slate-500">No apps registered yet.</p>
            ) : (
              <>
                <label className="flex items-center gap-2.5 text-sm text-slate-300 hover:text-slate-100 cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={selectedAppIds.length === 0}
                    onChange={() => {
                      setPage(1);
                      setSelectedAppIds([]);
                    }}
                    className="w-4 h-4 rounded border-slate-700 bg-slate-950 accent-emerald-500"
                  />
                  <span className="truncate font-medium">All APIs</span>
                </label>
                {apps.map((app) => (
                  <label
                    key={app.id}
                    className="flex items-center gap-2.5 text-sm text-slate-300 hover:text-slate-100 cursor-pointer py-1"
                  >
                    <input
                      type="checkbox"
                      checked={selectedAppIds.includes(app.id)}
                      onChange={() => {
                        setPage(1);
                        setSelectedAppIds(
                          selectedAppIds.includes(app.id) ? [] : [app.id],
                        );
                      }}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-950 accent-emerald-500"
                    />
                    <span className="truncate">{app.name}</span>
                  </label>
                ))}
              </>
            )}
          </FacetGroup>

          {/* Log Levels */}
          <FacetGroup title="Log Level">
            {LEVELS.map((lvl) => (
              <label
                key={lvl}
                className="flex items-center gap-2.5 text-sm text-slate-300 hover:text-white cursor-pointer py-1"
              >
                <input
                  type="checkbox"
                  checked={selectedLevels.includes(lvl)}
                  onChange={() =>
                    toggleItem(selectedLevels, lvl, setSelectedLevels)
                  }
                  className="w-4 h-4 rounded border-slate-700 bg-slate-950 accent-emerald-500"
                />
                <LevelDot level={lvl} />
                <span>{lvl}</span>
              </label>
            ))}
          </FacetGroup>

          {/* Event Types */}
          <FacetGroup title="Event Type">
            {EVENT_TYPES.map((t) => (
              <label
                key={t}
                className="flex items-center gap-2.5 text-sm text-slate-300 hover:text-white cursor-pointer py-1"
              >
                <input
                  type="checkbox"
                  checked={selectedEventTypes.includes(t)}
                  onChange={() =>
                    toggleItem(selectedEventTypes, t, setSelectedEventTypes)
                  }
                  className="w-4 h-4 rounded border-slate-700 bg-slate-950 accent-emerald-500"
                />
                <span>{t}</span>
              </label>
            ))}
          </FacetGroup>

          {/* HTTP Status */}
          <FacetGroup title="HTTP Status">
            <div className="flex flex-wrap gap-2">
              {STATUS_BUCKETS.map((bucket) => (
                <button
                  key={bucket}
                  onClick={() => {
                    setPage(1);
                    setStatusRange(statusRange === bucket ? "" : bucket);
                  }}
                  className={`px-3 py-1.5 rounded text-sm font-mono border transition-colors cursor-pointer ${
                    statusRange === bucket
                      ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {bucket}
                </button>
              ))}
            </div>
          </FacetGroup>
        </aside>

        {/* Log Table Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Inline Event Volume Histogram (Splunk-style zoom) */}
          <EventVolumeHistogram
            data={volumeData}
            isLoading={isVolumeLoading}
            isZoomed={Boolean(customRange)}
            onZoomRange={handleZoomRange}
            onResetZoom={handleResetZoom}
          />

          {/* Status Summary Bar */}
          <div className="px-4 py-2 border-b border-slate-800/80 bg-slate-950 flex items-center justify-between text-xs text-slate-400">
            <div>
              {data ? (
                <span>
                  Showing{" "}
                  <strong className="text-slate-200">
                    {data.items.length}
                  </strong>{" "}
                  of{" "}
                  <strong className="text-slate-200">
                    {data.totalCount.toLocaleString()}
                  </strong>{" "}
                  events
                </span>
              ) : (
                <span>Loading events...</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1 rounded border border-slate-800 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono">
                Page {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1 rounded border border-slate-800 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* High-Density Table */}
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-slate-400 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-5 w-48">Timestamp</th>
                  <th className="py-3 px-5 w-44">App</th>
                  <th className="py-3 px-5 w-28">Level</th>
                  <th className="py-3 px-5 w-32">Type</th>
                  <th className="py-3 px-5 w-24">Status</th>
                  <th className="py-3 px-5 w-24 text-right">Latency</th>
                  <th className="py-3 px-5">Message / Endpoint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-12 text-center text-slate-400 font-sans"
                    >
                      Searching logs...
                    </td>
                  </tr>
                ) : !data || data.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-12 text-center text-slate-500 font-sans"
                    >
                      No logs match your current filters.
                    </td>
                  </tr>
                ) : (
                  data.items.map((row: LogSummaryDto) => {
                    const isSelected = row.id === selectedLogId;
                    return (
                      <tr
                        key={row.id}
                        ref={(el) => {
                          if (el) {
                            rowRefs.current.set(row.id, el);
                          } else {
                            rowRefs.current.delete(row.id);
                          }
                        }}
                        aria-selected={isSelected}
                        onClick={() => setSelectedLogId(row.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-emerald-500/15 hover:bg-emerald-500/20"
                            : "hover:bg-slate-800/60"
                        }`}
                      >
                        <td
                          className={`py-2.5 px-5 whitespace-nowrap border-l-2 ${
                            isSelected
                              ? "border-l-emerald-400 text-slate-200"
                              : "border-l-transparent text-slate-400"
                          }`}
                        >
                          {new Date(row.timestamp).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-5 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-sans font-medium text-[11px]">
                            {row.applicationName}
                          </span>
                        </td>
                        <td className="py-2.5 px-5 whitespace-nowrap">
                          <LevelBadge level={row.level} />
                        </td>
                        <td className="py-2.5 px-5 text-slate-400 whitespace-nowrap font-sans">
                          {row.eventType}
                        </td>
                        <td className="py-2.5 px-5 whitespace-nowrap">
                          {row.statusCode != null ? (
                            <StatusBadge code={row.statusCode} />
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2.5 px-5 text-right text-slate-400 whitespace-nowrap">
                          {row.elapsedMs != null
                            ? `${row.elapsedMs.toFixed(0)}ms`
                            : "—"}
                        </td>
                        <td className="py-2.5 px-5 text-slate-200 max-w-3xl truncate">
                          {row.httpMethod && (
                            <span className="text-sky-400 font-semibold mr-1.5">
                              {row.httpMethod}
                            </span>
                          )}
                          {row.targetHost ? (
                            <span className="text-indigo-300 mr-1">
                              {row.targetHost}
                            </span>
                          ) : null}
                          {row.requestPath &&
                          !row.message?.includes(row.requestPath) ? (
                            <span className="text-slate-300 mr-2">
                              {row.requestPath}
                              {row.queryString ?? ""}
                            </span>
                          ) : null}
                          <span className="text-slate-300">
                            {row.message || row.exceptionType || "—"}
                          </span>
                          {row.queryString &&
                          row.message &&
                          !row.message.includes(row.queryString) ? (
                            <span className="text-slate-400 ml-1.5">
                              {row.queryString}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Always-Docked Log Detail Panel */}
        <LogDetailDrawer
          logId={selectedLogId}
          onClose={() => setSelectedLogId(null)}
          onSelectLog={(id) => setSelectedLogId(id)}
        />
      </div>
    </div>
  );
}

function FacetGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
        {title}
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function LevelDot({ level }: { level: string }) {
  const color =
    level === "Critical" || level === "Error"
      ? "bg-rose-500"
      : level === "Warning"
        ? "bg-amber-400"
        : level === "Information"
          ? "bg-sky-400"
          : "bg-slate-500";
  return <span className={`w-2 h-2 rounded-full ${color}`} />;
}

function LevelBadge({ level }: { level: string }) {
  const styles =
    level === "Critical"
      ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
      : level === "Error"
        ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
        : level === "Warning"
          ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
          : level === "Information"
            ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
            : "bg-slate-800 text-slate-400 border-slate-700";

  return (
    <span
      className={`px-1.5 py-0.5 rounded border text-[11px] font-sans font-medium ${styles}`}
    >
      {level}
    </span>
  );
}

function StatusBadge({ code }: { code: number }) {
  const styles =
    code >= 500
      ? "text-rose-400"
      : code >= 400
        ? "text-amber-400"
        : code >= 200 && code < 300
          ? "text-emerald-400"
          : "text-slate-300";
  return <span className={`font-semibold ${styles}`}>{code}</span>;
}
