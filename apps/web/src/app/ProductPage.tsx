import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bundle, Claim } from '../contract/types';
import {
  ConflictsPanel,
  conflictPairs,
  EvidenceDrawer,
  GapsPanel,
  Ledger,
} from '../features/evidence';
import {
  buildJourney,
  journeyReducer,
  placeName,
  supplyChainFor,
  useJourney,
  type JourneyAction,
} from '../features/journey';
import type { BikeHandle } from '../features/bike';
import type { GlobeHandle } from '../features/globe';
import { buildChapter, overviewRows } from './chapterModel';
import { Chapter, OverviewChapter } from './Chapter';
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
const CONTROLS_ID = 'journey-controls';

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

/**
 * The product page. The journey is paused until the reader starts it. Playback, and the globe's
 * turning and the flow of its lines, stop when the reader pauses the journey or opens evidence.
 */
export function ProductPage({ bundle, baseUrl, record }: ProductPageProps) {
  const steps = useMemo(() => buildJourney(bundle), [bundle]);
  const reducer = useMemo(() => journeyReducer(steps), [steps]);
  const {
    state,
    step,
    dispatch: dispatchJourney,
  } = useJourney(steps, {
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
  const [userPaused, setUserPaused] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  // A reader's pick applies to the step it was made on. Moving on clears it.
  const pickedNodeId = pick !== null && pick.index === state.index ? pick.nodeId : null;
  const view = useMemo(() => stageView(bundle, step, pickedNodeId), [bundle, step, pickedNodeId]);
  const globe = useMemo(() => buildStageGlobe(bundle, view), [bundle, view]);
  const chapterId = view.focusNodeId ?? chapterNodeId(steps, state.index);
  const chapter = useMemo(
    () => (chapterId === null ? null : buildChapter(bundle, chapterId, claims)),
    [bundle, chapterId, claims],
  );
  const overview = useMemo(() => overviewRows(bundle), [bundle]);
  const pairs = useMemo(() => conflictPairs(bundle), [bundle]);
  const partLabels = useMemo(
    () => new Map(bundle.nodes.map((node) => [node.id, node.label])),
    [bundle],
  );

  /**
   * Every change the reader makes goes through here. A step change the reader made is announced
   * in words, and a pause the reader made stops the globe as well.
   */
  const readerDispatch = useCallback(
    (action: JourneyAction) => {
      const next = reducer(state, action);
      dispatchJourney(action);
      if (action.type === 'toggle') {
        setUserPaused(state.playing);
      } else if (action.type === 'play') {
        setUserPaused(false);
      } else if (action.type === 'pause') {
        setUserPaused(true);
      }
      if (next.index !== state.index) {
        const target = steps[next.index];
        if (target !== undefined) {
          setAnnouncement(`Step ${next.index + 1} of ${steps.length}: ${target.title}`);
        }
      }
    },
    [dispatchJourney, reducer, state, steps],
  );

  const openEvidence = useCallback(
    (claimIds: string[], title: string) => {
      // Opening evidence pauses playback, so the statement shown in the drawer stays the one behind it.
      dispatchJourney({ type: 'pause' });
      setEvidence({ claimIds, title });
    },
    [dispatchJourney],
  );

  const selectNode = useCallback(
    (nodeId: string) => {
      dispatchJourney({ type: 'pause' });
      const index = steps.findIndex((item) => item.kind === 'part' && item.nodeId === nodeId);
      if (index >= 0) {
        setPick(null);
        readerDispatch({ type: 'goto', index });
        return;
      }
      setPick({ nodeId, index: state.index });
    },
    [dispatchJourney, readerDispatch, steps, state.index],
  );

  /** A place on the globe: its part's step opens, and the place's own statements open as evidence. */
  const selectPlace = useCallback(
    (placeId: string) => {
      const place = bundle.places.find((candidate) => candidate.id === placeId);
      if (place === undefined) {
        return;
      }
      const hero = bundle.hero_node_ids.find((heroId) => {
        const chain = supplyChainFor(bundle, heroId);
        const reached = new Set([
          heroId,
          ...chain.makers.map((node) => node.id),
          ...chain.sites.map((node) => node.id),
          ...chain.materials.map((node) => node.id),
        ]);
        return place.node_ids.some((id) => reached.has(id));
      });
      if (hero !== undefined) {
        selectNode(hero);
      }
      openEvidence(place.claim_ids, placeName(place.label));
    },
    [bundle, openEvidence, selectNode],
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
    dispatchJourney({ type: 'pause' });
    dispatchJourney({ type: 'goto', index: steps.findIndex((item) => item.id === id) });
  }, [dispatchJourney, steps, record]);

  // Back, forward and pasted links move the journey too.
  useEffect(() => {
    if (record) {
      return;
    }
    const onHashChange = () => {
      const id = readStepHash(
        window.location.hash,
        steps.map((item) => item.id),
      );
      if (id === null) {
        return;
      }
      const index = steps.findIndex((item) => item.id === id);
      dispatchJourney({ type: 'pause' });
      dispatchJourney({ type: 'goto', index });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [dispatchJourney, steps, record]);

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
      dispatchJourney({ type: 'play' });
    }
  }, [record, state.playing, dispatchJourney]);

  const showMethod = useCallback(() => {
    const target = document.getElementById('method');
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const bundleUrl = `${productBase(baseUrl, bundle.id)}bundle.json`;
  const svgUrl = `${productBase(baseUrl, bundle.id)}${bundle.illustration.asset}`;
  const motion = !userPaused;

  return (
    <>
      {!record && (
        <a className={styles.skip} href={`#${CONTROLS_ID}`}>
          Skip to the journey controls
        </a>
      )}
      {!record && <TopBar researchedAt={bundle.researched_at} onMethod={showMethod} />}

      <main id="main" className={record ? styles.recording : styles.page}>
        <Masthead bundle={bundle} />

        <Stage
          bundle={bundle}
          svgUrl={svgUrl}
          steps={steps}
          step={step}
          state={state}
          dispatch={readerDispatch}
          view={view}
          globe={globe}
          motion={motion}
          announcement={announcement}
          onSelectNode={selectNode}
          onSelectPlace={selectPlace}
          onOpenEvidence={openEvidence}
          bikeRef={bikeRef}
          globeRef={globeRef}
          controlsId={CONTROLS_ID}
        />

        {!record && chapter !== null && (
          <Chapter bundle={bundle} chapter={chapter} onOpenEvidence={openEvidence} />
        )}

        {!record && chapter === null && (
          <OverviewChapter
            rows={overview}
            onSelectNode={selectNode}
            onOpenEvidence={openEvidence}
          />
        )}

        {!record && (
          <div className={styles.conflicts}>
            <ConflictsPanel
              pairs={pairs}
              labels={partLabels}
              heading="Where the listings disagree"
              emptyText="No two sources disagree in this bundle."
              onOpenEvidence={openEvidence}
            />
          </div>
        )}

        {!record && (
          <section className={styles.index} aria-label="Parts index">
            <Ledger
              bundle={bundle}
              activeNodeId={chapterId}
              onSelectNode={selectNode}
              onOpenEvidence={openEvidence}
            />
            <GapsPanel bundle={bundle} headingLevel={2} />
          </section>
        )}

        {!record && <Method bundle={bundle} bundleUrl={bundleUrl} />}
      </main>

      {!record && (
        <footer className={styles.footer}>
          <div className={styles.footerInner}>
            <span className={styles.wordmark}>Supply Chain Atlas</span>
            <span className={styles.kicker}>{bundle.title}</span>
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
