import React, { useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  CodeBlock,
  Heading,
  Inline,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const card = xcss({
  padding: 'space.150',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  borderRadius: 'border.radius',
  backgroundColor: 'color.background.neutral.subtle',
});

const section = xcss({
  paddingTop: 'space.100',
  paddingBottom: 'space.100',
});

const gradeAppearance = {
  A: 'success',
  B: 'moved',
  C: 'inprogress',
  D: 'removed',
};

function SourceLine({ source }) {
  if (!source) return null;
  const label =
    source.kind === 'comment'
      ? 'comment'
      : source.kind === 'page'
        ? 'Confluence page'
        : source.kind === 'description'
          ? 'description'
          : source.kind || 'source';
  const parts = [label];
  if (source.author) parts.push(`@${source.author}`);
  if (source.created) parts.push(String(source.created).slice(0, 10));

  return (
    <Inline space="space.050" alignBlock="center">
      <Text size="small" color="color.text.subtle">
        {parts.join(' · ')}
      </Text>
      {source.url ? (
        <Link href={source.url} openNewTab>
          <Text size="small">open</Text>
        </Link>
      ) : null}
    </Inline>
  );
}

function DecisionList({ decisions }) {
  if (!decisions || decisions.length === 0) {
    return (
      <Text size="small" color="color.text.subtle">
        Nothing recorded. The reasoning behind this work lives outside the issue.
      </Text>
    );
  }
  return (
    <Stack space="space.100">
      {decisions.map((decision, index) => (
        <Box key={index} xcss={section}>
          <Stack space="space.050">
            <Text>{decision.statement}</Text>
            <SourceLine source={decision.source} />
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function QuestionList({ questions }) {
  if (!questions || questions.length === 0) return null;
  return (
    <Stack space="space.050">
      {questions.map((question, index) => (
        <Text key={index} size="small">
          {question.text}
          {question.author ? ` — @${question.author}` : ''}
          {question.ageDays !== null && question.ageDays !== undefined ? ` · ${question.ageDays}d` : ''}
        </Text>
      ))}
    </Stack>
  );
}

function RelatedList({ related }) {
  const issues = (related && related.issues) || [];
  const pages = (related && related.pages) || [];
  if (issues.length === 0 && pages.length === 0) return null;
  return (
    <Stack space="space.050">
      {issues.map((issue) => (
        <Inline key={issue.key} space="space.050">
          <Text size="small">
            {issue.key} · {issue.status || 'unknown'}
          </Text>
          {issue.url ? (
            <Link href={issue.url} openNewTab>
              <Text size="small">{issue.summary}</Text>
            </Link>
          ) : (
            <Text size="small">{issue.summary}</Text>
          )}
        </Inline>
      ))}
      {pages.map((page) => (
        <Inline key={page.id || page.title} space="space.050">
          <Text size="small" color="color.text.subtle">
            page
          </Text>
          {page.url ? (
            <Link href={page.url} openNewTab>
              <Text size="small">{page.title}</Text>
            </Link>
          ) : (
            <Text size="small">{page.title}</Text>
          )}
        </Inline>
      ))}
    </Stack>
  );
}

function GraphSignals({ graph }) {
  if (!graph || !graph.available || !graph.signals || graph.signals.length === 0) {
    return (
      <Text size="small" color="color.text.subtle">
        Teamwork Graph returned no cross-app signals for this item.
      </Text>
    );
  }
  return (
    <Stack space="space.050">
      {graph.signals.map((signal) => (
        <Inline key={signal.label} space="space.100">
          <Text size="small" weight="medium">
            {signal.label}
          </Text>
          <Text size="small" color="color.text.subtle">
            {signal.value}
          </Text>
        </Inline>
      ))}
    </Stack>
  );
}

const App = () => {
  const context = useProductContext();
  const productContext = useMemo(() => context || {}, [context]);

  const issueKey =
    (productContext.extension && productContext.extension.issue && productContext.extension.issue.key) || '';
  const cloudId = productContext.cloudId || '';
  const siteUrl = productContext.siteUrl || '';

  const [state, setState] = useState({ status: 'loading' });
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState('');

  const load = async () => {
    if (!issueKey) {
      setState({ status: 'error', error: 'No issue in panel context.' });
      return;
    }
    setState({ status: 'loading' });
    try {
      const response = await invoke('getBrief', { issueKey, cloudId, siteUrl });
      if (!response || !response.ok) {
        setState({ status: 'error', error: (response && response.error) || 'Unknown error' });
        return;
      }
      setState({ status: 'ready', brief: response.brief });
    } catch (error) {
      setState({ status: 'error', error: String(error && error.message ? error.message : error) });
    }
  };

  useEffect(() => {
    load();
  }, [issueKey]);

  const postBrief = async () => {
    if (state.status !== 'ready') return;
    setPosting(true);
    setPosted('');
    try {
      const note = state.brief.markdown;
      const response = await invoke('saveNote', {
        issueKey,
        cloudId,
        siteUrl,
        note,
        brief: state.brief,
        postComment: true,
      });
      setPosted(response && response.ok ? 'Posted as a comment.' : `Could not post: ${(response && response.error) || 'unknown'}`);
    } catch (error) {
      setPosted(`Could not post: ${String(error && error.message ? error.message : error)}`);
    } finally {
      setPosting(false);
    }
  };

  if (state.status === 'loading') {
    return (
      <Box xcss={xcss({ padding: 'space.200' })}>
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text size="small">Reading decisions, questions and linked work…</Text>
        </Inline>
      </Box>
    );
  }

  if (state.status === 'error') {
    return (
      <Box xcss={xcss({ padding: 'space.200' })}>
        <SectionMessage appearance="error" title="Baton could not build the brief">
          <Text size="small">{state.error}</Text>
        </SectionMessage>
        <Box xcss={xcss({ paddingTop: 'space.100' })}>
          <Button appearance="default" onClick={load}>
            Try again
          </Button>
        </Box>
      </Box>
    );
  }

  const brief = state.brief;
  const fidelity = brief.fidelity || { factors: [], gaps: [] };
  const drift = brief.drift || { flags: [] };
  const graphErrors = (brief.diagnostics || []).filter((item) => item.step === 'teamwork-graph');

  return (
    <Box xcss={xcss({ padding: 'space.150' })}>
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <Heading size="small">Baton</Heading>
            <Lozenge appearance={gradeAppearance[fidelity.grade] || 'default'}>
              {fidelity.score}/100 · {fidelity.grade}
            </Lozenge>
          </Inline>
          <Button appearance="subtle" onClick={load}>
            Refresh
          </Button>
        </Inline>

        <Text size="small" color="color.text.subtle">
          {fidelity.summary}
        </Text>

        <ProgressBar
          value={Math.max(0, Math.min(1, (fidelity.score || 0) / 100))}
          appearance={fidelity.score >= 70 ? 'success' : 'default'}
        />

        {drift.flags.length > 0 ? (
          <SectionMessage appearance="warning" title={`${drift.flags.length} possible conflict with an earlier decision`}>
            <Stack space="space.050">
              {drift.flags.slice(0, 3).map((flag, index) => (
                <Text key={index} size="small">
                  “{flag.quote}” ({flag.cue})
                </Text>
              ))}
            </Stack>
          </SectionMessage>
        ) : null}

        <Box xcss={card}>
          <Stack space="space.100">
            <Heading size="xsmall">Decisions on record</Heading>
            <DecisionList decisions={brief.decisions} />
          </Stack>
        </Box>

        {brief.areaDecisions && brief.areaDecisions.length > 0 ? (
          <Box xcss={card}>
            <Stack space="space.100">
              <Heading size="xsmall">Decisions in related work</Heading>
              <DecisionList decisions={brief.areaDecisions} />
            </Stack>
          </Box>
        ) : null}

        {brief.openQuestions && brief.openQuestions.length > 0 ? (
          <Box xcss={card}>
            <Stack space="space.100">
              <Inline space="space.100" alignBlock="center">
                <Heading size="xsmall">Still open</Heading>
                <Badge>{brief.openQuestions.length}</Badge>
              </Inline>
              <QuestionList questions={brief.openQuestions} />
            </Stack>
          </Box>
        ) : null}

        {(brief.related && (brief.related.issues.length > 0 || brief.related.pages.length > 0)) ? (
          <Box xcss={card}>
            <Stack space="space.100">
              <Heading size="xsmall">Related work</Heading>
              <RelatedList related={brief.related} />
            </Stack>
          </Box>
        ) : null}

        <Box xcss={card}>
          <Stack space="space.100">
            <Heading size="xsmall">Across apps</Heading>
            <GraphSignals graph={brief.graph} />
            {graphErrors.length > 0 ? (
              <Text size="small" color="color.text.subtle">
                Graph note: {graphErrors[0].error}
              </Text>
            ) : null}
          </Stack>
        </Box>

        {fidelity.gaps && fidelity.gaps.length > 0 ? (
          <Box xcss={card}>
            <Stack space="space.100">
              <Heading size="xsmall">Write this down before handing off</Heading>
              <Stack space="space.050">
                {fidelity.gaps.slice(0, 4).map((gap) => (
                  <Text key={gap.name} size="small">
                    {gap.detail} (−{gap.lost})
                  </Text>
                ))}
              </Stack>
            </Stack>
          </Box>
        ) : null}

        <Inline space="space.100" alignBlock="center">
          <Button appearance="primary" onClick={postBrief} isDisabled={posting}>
            {posting ? 'Posting…' : 'Post brief as comment'}
          </Button>
        </Inline>
        {posted ? (
          <Text size="small" color="color.text.subtle">
            {posted}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
