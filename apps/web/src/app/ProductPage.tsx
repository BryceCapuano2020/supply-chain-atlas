import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bundle, Claim } from '../contract/types';
import { EvidenceDrawer, GapsPanel, Ledger } from '../features/evidence';
import { buildJourney, useJourney } from '../features/journey';
import type { BikeHandle } from '../features/bike';
import type { GlobeHandle } from '../features/globe';
import { buildChapter } from './chapterModel';
import { Chapter } from './Chapter';
import { Masthead } from './Masthead';
import { Method } from './Method';
import { readStepHash, stepHash } from './hash';
import { buildStageGlobe, Stage } from './Stage';
import { TopBar } from './TopBar';
import { chapterNodeId, stageView } from './stageView';
import { useIdleCursor } from './useIdleCursor';
import styles from './Page.module.css';

const DEFAULT_INTERVAL_MS = 6000;
/** The recording view holds each step for five seconds and loops. */
const RECORD_INTERVAL_MS = 5000;

interface EvidenceRequest {
  claimIds: string[];
  title: string;
}

interface ProductPageProps {
  bundle: Bundle;
  /** Base URL of the deployed site, with a trailing slash. */
  baseUrl: string;
  /** Clean recording view: no top bar or footer, autoplays and loops. */
  record: boolean;
}

function productBase(baseUrl: string, id: string): string {
  return `${baseUrl}products/${encodeURIComponent(id)}/`;
}

export function ProductPage({ bundle, baseUrl, record }: ProductPageProps) {
  const steps = useMemo(() => buildJourney(bundle), [bundle]);
  const { state, step, dispatch } = useJourney(steps, {
    intervalMs: record ? RECORD_INTERVAL_MS : DEFAULT_INTERVAL_MS,
  });
  const claims = useMemo(
    () => new Map<string, Claim>(bundle.claims.map((claim) => [claim.id, claim])),
    [bundle],
  );
  const globeRef = useRef<GlobeHandle>(null);
  const bikeRef = useRef<BikeHandle>(null);
  const restoredRef = useRef(false);
  useIdleCursor(record);

  const [pick, setPick] = useState<{ nodeId: string; index: number } | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);

  // A reader's pick applies to the step it was made on. Moving on clears it.
  const pickedNodeId = pick !== null && pick.index === state.index ? pick.nodeId : null;
  const view = useMemo(() => stageView(bundle, step, pickedNodeId), [bundle, step, pickedNodeId]);
  const globe = useMemo(() => buildStageGlobe(bundle, view), [bundle, view]);
  const chapterId = view.focusNodeId ?? chapterNodeId(steps, state.index);
  const chapter = useMemo(
    () => (chapterId === null ? null : buildChapter(bundle, chapterId, claims)),
    [bundle, chapterId, claims],
  );

  const openEvidence = useCallback((claimIds: string[], title: string) => {
    setEvidence({ claimIds, title });
  }, []);

  const selectNode = useCallback(
    (nodeId: string) => {
      dispatch({ type: 'pause' });
      const index = steps.findIndex((item) => item.kind === 'part' && item.nodeId === nodeId);
      if (index >= 0) {
        setPick(null);
        dispatch({ type: 'goto', index });
        return;
      }
      setPick({ nodeId, index: state.index });
    },
    [dispatch, steps, state.index],
  );

  // Restore a step named in the URL. A shared link opens paused on that step.
  useEffect(() => {
    if (restoredRef.current || record) {
      return;
    }
    restoredRef.current = true;
    const id = readStepHash(
      window.location.hash,
      steps.map((item) => item.id),
    );
    if (id === null) {
      return;
    }
    dispatch({ type: 'pause' });
    dispatch({ type: 'goto', index: steps.findIndex((item) => item.id === id) });
  }, [dispatch, steps, record]);

  useEffect(() => {
    if (record) {
      return;
    }
    const next = stepHash(step.id);
    if (window.location.hash !== next) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}${next}`,
      );
    }
  }, [record, step.id]);

  // The recording view never stops: it plays, and the reducer loops it back to the start.
  useEffect(() => {
    if (record && !state.playing) {
      dispatch({ type: 'play' });
    }
  }, [record, state.playing, dispatch]);

  const showMethod = useCallback(() => {
    const target = document.getElementById('method');
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const bundleUrl = `${productBase(baseUrl, bundle.id)}bundle.json`;
  const svgUrl = `${productBase(baseUrl, bundle.id)}${bundle.illustration.asset}`;

  return (
    <>
      {!record && <TopBar researchedAt={bundle.researched_at} onMethod={showMethod} />}

      <main id="main" className={record ? styles.recording : styles.page}>
        <Masthead bundle={bundle} />

        <Stage
          bundle={bundle}
          svgUrl={svgUrl}
          steps={steps}
          step={step}
          state={state}
          dispatch={dispatch}
          view={view}
          globe={globe}
          onSelectNode={selectNode}
          onOpenEvidence={openEvidence}
          bikeRef={bikeRef}
          globeRef={globeRef}
        />

        {!record && chapter !== null && (
          <Chapter bundle={bundle} chapter={chapter} onOpenEvidence={openEvidence} />
        )}

        {!record && (
          <section className={styles.index} aria-label="Component index">
            <Ledger
              bundle={bundle}
              activeNodeId={chapterId}
              onSelectNode={selectNode}
              onOpenEvidence={openEvidence}
            />
            <GapsPanel bundle={bundle} />
          </section>
        )}

        {!record && <Method bundle={bundle} bundleUrl={bundleUrl} />}
      </main>

      {!record && (
        <footer className={styles.footer}>
          <div className={styles.footerInner}>
            <span className={styles.wordmark}>Supply Chain Atlas</span>
            <span className={styles.kicker}>
              Bundle {bundle.id} · schema {bundle.schema_version}
            </span>
          </div>
        </footer>
      )}

      <EvidenceDrawer
        bundle={bundle}
        claimIds={evidence?.claimIds ?? null}
        title={evidence?.title}
        onClose={() => setEvidence(null)}
      />
    </>
  );
}
