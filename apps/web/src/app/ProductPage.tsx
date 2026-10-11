import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';

import { placeName, supplyChainFor } from '../data';
import { EvidenceDrawer, GapsPanel } from '../features/evidence';
import {
  beatOf,
  buildJourney,
  journeyReducer,
  useJourney,
  type JourneyAction,
  type JourneyStep,
} from '../features/journey';

import { buildDossier, overviewRows } from './chapterModel';
import { stepHash } from './hash';
import { Masthead } from './Masthead';
import styles from './Page.module.css';
import { disputeMatrix, disputesForPart } from './sections/disputes';
import { buildStageGlobe, Stage } from './Stage';
import { chapterNodeId, stageView } from './stageView';
import { pushFindingLink, useFindingLink } from './useFindingLink';
import { useStepHash } from './useStepHash';

/** The recording composition is its own chunk: a reader who never records does not download it. */
const RecordView = lazy(() =>
  import('./record/RecordView').then((module) => ({ default: module.RecordView })),
);
/**
 * The dossier and the sections below the stage are read after the journey, so they are their own chunks. The
 * entry carries the stage and the first screen only.
 */

const PartDossier = lazy(() =>
  import('./Chapter').then((module) => ({ default: module.PartDossier })),
);
const OverviewDossier = lazy(() =>
  import('./Chapter').then((module) => ({ default: module.OverviewDossier })),
);
const Method = lazy(() => import('./Method').then((module) => ({ default: module.Method })));
const Bibliography = lazy(() =>
  import('./sections/Bibliography').then((module) => ({ default: module.Bibliography })),
);
const DisputeMatrixSection = lazy(() =>
  import('./sections/DisputeMatrix').then((module) => ({ default: module.DisputeMatrixSection })),
);
const PartsTable = lazy(() =>
  import('./sections/PartsTable').then((module) => ({ default: module.PartsTable })),
);

import type { Bundle, Claim } from '../contract/types';
import type { GlobeHandle } from '../features/globe';
import type { IllustrationHandle } from '../features/illustration';

const DEFAULT_INTERVAL_MS = 6000;

/**
 * Scrolls a section into view and focuses its heading, so a keyboard reader lands in it. Where the
 * engine has no scrollIntoView (jsdom has none), the section is only focused.
 */
function revealSection(id: string): void {
  const target = document.getElementById(id);
  if (target === null) {
    return;
  }
  if (typeof Reflect.get(target, 'scrollIntoView') === 'function') {
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
  target.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
}
/** The journey's controls. The shell's skip link on an item page points here. */
export const CONTROLS_ID = 'journey-controls';

interface EvidenceRequest {
  claimIds: string[];
  title: string;
}

/** The step announcement a reader hears: "Step 5 of 11: Frame, who makes it". */
export function stepAnnouncement(steps: readonly JourneyStep[], index: number): string {
  const step = steps[index];
  if (step === undefined) {
    return '';
  }
  const beat =
    step.kind === 'part' || step.kind === 'materials' ? `, ${beatOf(step).toLowerCase()}` : '';
  return `Step ${index + 1} of ${steps.length}: ${step.title}${beat}`;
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
  const stepIds = useMemo(() => steps.map((item) => item.id), [steps]);
  const reducer = useMemo(() => journeyReducer(steps), [steps]);
  const [stageActive, setStageActive] = useState(true);
  const {
    state,
    step,
    dispatch: dispatchJourney,
  } = useJourney(steps, {
    intervalMs: DEFAULT_INTERVAL_MS,
    active: stageActive,
  });
  const claims = useMemo(
    () => new Map<string, Claim>(bundle.claims.map((claim) => [claim.id, claim])),
    [bundle],
  );
  const globeRef = useRef<GlobeHandle>(null);
  const illustrationRef = useRef<IllustrationHandle>(null);
  useStepHash({ stepIds, currentId: step.id, dispatch: dispatchJourney, enabled: !record });

  const [pick, setPick] = useState<string | null>(null);
  const [linkFeedback, setLinkFeedback] = useState('');
  const [returnTarget, setReturnTarget] = useState<{ offset: number; section: string } | null>(
    null,
  );
  const partIds = useMemo(
    () => bundle.nodes.filter((node) => node.kind === 'component').map((node) => node.id),
    [bundle],
  );
  const claimIds = useMemo(() => bundle.claims.map((claim) => claim.id), [bundle]);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);
  // The drawer is mounted on the first open, so its chunk loads then, and stays mounted after that.
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  // The control that opened the evidence drawer, so closing it returns focus there (WCAG 2.4.3).
  const openerRef = useRef<HTMLElement | null>(null);
  // Counts the reader's part selections. Each one scrolls the dossier into view, even a repeat.
  const [dossierRequest, setDossierRequest] = useState(0);
  // Set by a selection made from the parts table or the matrix, and read once the dossier is in the page.
  const revealPending = useRef(false);

  // A manual part selection stays put until the reader moves on or explicitly starts playback.
  const pickedNodeId = pick;
  const view = useMemo(() => stageView(bundle, step, pickedNodeId), [bundle, step, pickedNodeId]);
  const globe = useMemo(() => buildStageGlobe(bundle, view), [bundle, view]);
  const chapterId = view.focusNodeId ?? chapterNodeId(steps, state.index);
  const dossier = useMemo(
    () => (chapterId === null ? null : buildDossier(bundle, chapterId, claims)),
    [bundle, chapterId, claims],
  );
  const matrix = useMemo(() => disputeMatrix(bundle), [bundle]);
  const partDisputes = useMemo(
    () => (chapterId === null ? [] : disputesForPart(matrix, chapterId)),
    [matrix, chapterId],
  );
  const overview = useMemo(() => overviewRows(bundle), [bundle]);

  const onDossierShown = useCallback(() => {
    if (revealPending.current) {
      revealPending.current = false;
      revealSection('dossier');
    }
  }, []);

  /**
   * Every change the reader makes goes through here. A step change the reader made is announced in words,
   * and it is a history entry, so Back returns to the step before. A pause the reader made stops the globe.
   */
  const readerDispatch = useCallback(
    (action: JourneyAction) => {
      const next = reducer(state, action);
      const starting = action.type === 'play' || (action.type === 'toggle' && !state.playing);
      if (next.index !== state.index || starting) {
        setPick(null);
        if (starting && !record) pushFindingLink(null);
      }
      dispatchJourney(action);
      if (action.type === 'goto' || action.type === 'next' || action.type === 'prev') {
        dispatchJourney({ type: 'pause' });
      }
      if (next.index !== state.index) {
        setAnnouncement(stepAnnouncement(steps, next.index));
        if (!record) {
          const target = steps[next.index];
          if (target !== undefined) {
            pushFindingLink(null, null, stepHash(target.id));
          }
        }
      }
    },
    [dispatchJourney, record, reducer, state, steps],
  );

  const openEvidence = useCallback(
    (claimIds: string[], title: string) => {
      // Opening evidence pauses playback, so the statement shown in the drawer stays the one behind it.
      const active = document.activeElement;
      openerRef.current = active instanceof HTMLElement ? active : null;
      dispatchJourney({ type: 'pause' });
      setDrawerMounted(true);
      setEvidence({ claimIds, title });
    },
    [dispatchJourney],
  );

  const closeEvidence = useCallback(() => {
    setEvidence(null);
    const opener = openerRef.current;
    openerRef.current = null;
    // The drawer restores focus itself; this covers an opener that was re-rendered away while it was open.
    if (opener?.isConnected === true) {
      window.requestAnimationFrame(() => {
        if (opener.isConnected && document.activeElement?.tagName === 'BODY') {
          opener.focus({ preventScroll: true });
        }
      });
    }
  }, []);

  const selectNode = useCallback(
    (nodeId: string) => {
      dispatchJourney({ type: 'pause' });
      const index = steps.findIndex((item) => item.kind === 'part' && item.nodeId === nodeId);
      if (index >= 0) {
        setPick(null);
        dispatchJourney({ type: 'goto', index });
        setAnnouncement(stepAnnouncement(steps, index));
        pushFindingLink(nodeId, null, stepHash(steps[index]?.id ?? step.id));
        return;
      }
      setPick(nodeId);
      pushFindingLink(nodeId);
    },
    [dispatchJourney, steps, step.id],
  );

  /**
   * An illustration part. A traced part opens its own step. A part with no trace is selected, so the
   * dossier below follows it, and its evidence opens: the hotspot does something, or it is not a button.
   */
  const selectIllustrationPart = useCallback(
    (nodeId: string) => {
      const traced = steps.some((item) => item.kind === 'part' && item.nodeId === nodeId);
      if (traced) {
        selectNode(nodeId);
        return;
      }
      const node = bundle.nodes.find((candidate) => candidate.id === nodeId);
      if (node === undefined) {
        return;
      }
      dispatchJourney({ type: 'pause' });
      setPick(nodeId);
      pushFindingLink(nodeId);
      openEvidence(node.claim_ids, node.label);
    },
    [bundle, dispatchJourney, openEvidence, selectNode, steps],
  );

  /** A part chosen from the page (the table or the matrix): its dossier opens and is scrolled to. */
  const selectPart = useCallback(
    (nodeId: string) => {
      const section =
        document.activeElement?.closest('section') ?? document.getElementById('parts');
      setReturnTarget({
        offset: -(section?.getBoundingClientRect().top ?? 0),
        section: section?.id ?? 'parts',
      });
      revealPending.current = true;
      selectNode(nodeId);
      setDossierRequest((count) => count + 1);
    },
    [selectNode],
  );

  useFindingLink({
    parts: partIds,
    claims: claimIds,
    enabled: !record,
    onRestore: ({ part, claim }) => {
      dispatchJourney({ type: 'pause' });
      const subject = bundle.nodes.find((node) => node.id === claims.get(claim ?? '')?.subject_id);
      // Component evidence determines the selected component when a stale URL pairs different IDs.
      const restoredPart = subject?.kind === 'component' ? subject.id : part;
      const index =
        restoredPart === null
          ? -1
          : steps.findIndex((item) => item.kind === 'part' && item.nodeId === restoredPart);
      if (index >= 0) {
        setPick(null);
        dispatchJourney({ type: 'goto', index });
      } else {
        setPick(restoredPart);
      }
      if (claim !== null) {
        setDrawerMounted(true);
        const title =
          bundle.nodes.find((node) => node.id === restoredPart)?.label ??
          subject?.label ??
          'Finding';
        setEvidence({ claimIds: [claim], title });
      } else {
        setEvidence(null);
      }
    },
  });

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

  const bundleUrl = `${productBase(baseUrl, bundle.id)}bundle.json`;
  const svgUrl = `${productBase(baseUrl, bundle.id)}${bundle.illustration.asset}`;
  const motion = state.playing && stageActive;

  if (record) {
    // The recording is a composition of its own, not this page with its chrome hidden.
    return (
      <Suspense fallback={null}>
        <RecordView bundle={bundle} svgUrl={svgUrl} />
      </Suspense>
    );
  }

  return (
    <>
      <main id="main" tabIndex={-1} className={styles['page']}>
        <div className={styles['firstScreen']}>
          <Masthead bundle={bundle} />

          <nav className={styles['sectionNav']} aria-label="Study sections">
            <a href="#explore">Explore</a>
            <a href="#dossier">Part details</a>
            <a href="#disagreements">Build differences</a>
            <a href="#parts">Parts</a>
            <a href="#sources">Sources</a>
          </nav>

          <div id="explore">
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
              onActivityChange={setStageActive}
              announcement={announcement}
              onSelectNode={selectIllustrationPart}
              onSelectPlace={selectPlace}
              onOpenEvidence={openEvidence}
              illustrationRef={illustrationRef}
              globeRef={globeRef}
              controlsId={CONTROLS_ID}
            />
          </div>
        </div>

        <div className={styles['findingActions']}>
          <button
            type="button"
            onClick={() => {
              const url = new URL(window.location.href);
              if (chapterId !== null) url.searchParams.set('part', chapterId);
              url.searchParams.delete('claim');
              const clipboard = (navigator as Partial<Navigator>).clipboard;
              if (clipboard === undefined) {
                setLinkFeedback('Copy the address from your browser');
                return;
              }
              void clipboard.writeText(url.href).then(
                () => {
                  setLinkFeedback('Link copied');
                },
                () => {
                  setLinkFeedback('Copy the address from your browser');
                },
              );
            }}
          >
            Copy link to this finding
          </button>
          {returnTarget !== null && (
            <button
              type="button"
              onClick={() => {
                const section = document.getElementById(returnTarget.section);
                if (section === null) return;
                window.scrollTo({
                  top: section.getBoundingClientRect().top + window.scrollY + returnTarget.offset,
                  behavior: 'auto',
                });
                section.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
              }}
            >
              {returnTarget.section === 'disagreements'
                ? 'Back to build differences'
                : 'Back to parts'}
            </button>
          )}
          <span role="status">{linkFeedback}</span>
        </div>

        <Suspense fallback={null}>
          {dossier !== null && (
            <PartDossier
              bundle={bundle}
              dossier={dossier}
              disputes={partDisputes}
              onOpenEvidence={openEvidence}
              revealRequest={dossierRequest}
              onShown={onDossierShown}
            />
          )}

          {dossier === null && (
            <OverviewDossier
              rows={overview}
              onSelectNode={selectPart}
              onOpenEvidence={openEvidence}
            />
          )}
        </Suspense>

        <Suspense fallback={null}>
          <DisputeMatrixSection
            matrix={matrix}
            activeNodeId={chapterId}
            onSelectPart={selectPart}
            onOpenEvidence={openEvidence}
          />

          <PartsTable
            bundle={bundle}
            activeNodeId={chapterId}
            onSelectPart={selectPart}
            onOpenEvidence={openEvidence}
          />
        </Suspense>

        <GapsPanel bundle={bundle} headingLevel={2} />

        <Suspense fallback={null}>
          <Bibliography bundle={bundle} onOpenEvidence={openEvidence} />

          <Method bundle={bundle} bundleUrl={bundleUrl} />
        </Suspense>
      </main>

      {drawerMounted && (
        <Suspense fallback={null}>
          <EvidenceDrawer
            bundle={bundle}
            claimIds={evidence?.claimIds ?? null}
            title={evidence?.title}
            onClose={closeEvidence}
          />
        </Suspense>
      )}
    </>
  );
}
