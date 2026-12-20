// The home page: search, the calculators this user actually uses, the open
// project and the four domains. Everything shown comes from stored data —
// nothing here is a sample or a placeholder — and each list says what to do
// when it is empty.
import { DOMAINS, catalogueById, domainGroups, disciplineByName, searchItems } from "../catalogue";
import type { CurrentProject } from "../storage/currentProject";
import { LABELS } from "./labels";

interface Props {
  /** The same query as the top-bar search, so the two never disagree. */
  query: string;
  setQuery: (q: string) => void;
  favs: string[];
  recent: string[];
  project: CurrentProject | null;
  onOpen: (id: string) => void;
  onOpenWorkspaces: () => void;
  /** Open the menu with this domain expanded. */
  onOpenDomain: (domainId: string) => void;
  /** Open a discipline page (used by workflow search results). */
  onOpenDiscipline?: (discipline: string) => void;
}

export function HomeView({ query, setQuery, favs, recent, project, onOpen, onOpenWorkspaces, onOpenDomain, onOpenDiscipline }: Props) {
  const results = query.trim() ? searchItems(query) : [];
  const shown = results.slice(0, 8);
  const groups = domainGroups();
  const count = (domainId: string) => groups.find((g) => g.domain.id === domainId)?.disciplines.reduce((n, d) => n + d.items.length, 0) ?? 0;

  const recentItems = recent.map((id) => catalogueById(id)).filter((e) => e !== undefined).slice(0, 5);
  const favItems = favs.map((id) => catalogueById(id)).filter((e) => e !== undefined).slice(0, 6);

  return (
    <div className="home">
      <section className="home-hero" aria-label="Search">
        <h1 className="page">Surveying &amp; geomatics calculations</h1>
        <p className="hint">
          Local-first: every calculation runs in this browser. Nothing is sent anywhere, and the app works offline.
        </p>
        <div className="search home-search">
          <input
            type="search"
            aria-label="Search calculators and tools"
            placeholder="Search: bowditch, curve, UTM, RL…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {query.trim() && (
          <div className="home-results" aria-live="polite">
            {shown.length === 0 ? (
              <p className="note">
                No calculator matches “{query.trim()}”. Try a shorter word, such as “traverse”, “level”, “area” or “UTM”.
              </p>
            ) : (
              <>
                <ul className="home-list">
                  {shown.map((e) =>
                    e.kind === "workflow" ? (
                      <li key={e.id}>
                        <button
                          type="button"
                          className="home-item"
                          data-kind="workflow"
                          onClick={() => (onOpenDiscipline ? onOpenDiscipline(e.home.discipline) : onOpenDomain(disciplineByName(e.home.discipline)?.domain ?? "A"))}
                        >
                          <span className="home-item-title">{e.title}</span>
                          <span className="home-item-sub">
                            Workflow · {e.home.discipline}
                            {e.home.instrument ? ` · ${e.home.instrument}` : ""}
                            {e.implementation === "planned" ? " · Planned" : ""}
                          </span>
                        </button>
                      </li>
                    ) : (
                      <li key={e.id}>
                        <button type="button" className="home-item" onClick={() => onOpen(e.id)}>
                          <span className="home-item-title">{e.title}</span>
                          <span className="home-item-sub">{e.discipline}</span>
                        </button>
                      </li>
                    ),
                  )}
                </ul>
                {results.length > shown.length && (
                  <p className="hint">And {results.length - shown.length} more. Refine the search to see them.</p>
                )}
              </>
            )}
          </div>
        )}
      </section>

      <div className="home-grid">
        <section className="card" aria-label="Recent calculators">
          <h2>Recent</h2>
          {recentItems.length === 0 ? (
            <p className="home-empty">No calculators used yet. Open one from the menu and it will appear here.</p>
          ) : (
            <ul className="home-list">
              {recentItems.map((e) => (
                <li key={e.id}>
                  <button type="button" className="home-item" onClick={() => onOpen(e.id)}>
                    <span className="home-item-title">{e.title}</span>
                    <span className="home-item-sub">{e.discipline}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-label="Favourite calculators">
          <h2>Favourites</h2>
          {favItems.length === 0 ? (
            <p className="home-empty">No favourites yet. Tap the ☆ on a calculator to keep it here.</p>
          ) : (
            <ul className="home-list">
              {favItems.map((e) => (
                <li key={e.id}>
                  <button type="button" className="home-item" onClick={() => onOpen(e.id)}>
                    <span className="home-item-title">{e.title}</span>
                    <span className="home-item-sub">{e.discipline}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-label={LABELS.home.currentCard}>
          <h2>{LABELS.home.currentCard}</h2>
          {project ? (
            <>
              <p className="home-project">
                <strong>{project.projectName}</strong>
              </p>
              <button type="button" className="btn ghost small" onClick={onOpenWorkspaces}>{LABELS.home.change}</button>
            </>
          ) : (
            <>
              <p className="home-empty">{LABELS.home.empty}</p>
              <button type="button" className="btn ghost small" onClick={onOpenWorkspaces}>{LABELS.home.open}</button>
            </>
          )}
        </section>
      </div>

      <section aria-label="The four domains">
        <h2 className="home-domains-title">The four domains</h2>
        <div className="home-domains">
          {DOMAINS.map((d) => (
            <button type="button" key={d.id} className="card domain-card" onClick={() => onOpenDomain(d.id)}>
              <h3>{d.name}</h3>
              <p>{d.description}</p>
              <p className="home-item-sub">{count(d.id)} calculators</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
