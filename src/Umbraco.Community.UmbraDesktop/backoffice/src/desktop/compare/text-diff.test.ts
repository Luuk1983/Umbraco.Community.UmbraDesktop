import { expect } from '@open-wc/testing';
import { canonicalMarkup, diffText, diffRichText, plainText, UMBRADESKTOP_COMPARE_WORD_LIMIT } from './text-diff';

/** The parts as one readable line: `[-removed-]`, `{+added+}`, and what stayed as it is. */
const line = (parts: ReturnType<typeof diffText>) =>
  parts
    .map((p) => (p.kind === 'removed' ? `[-${p.text}-]` : p.kind === 'added' ? `{+${p.text}+}` : p.text))
    .join('');

describe('diffText', () => {
  it('marks the words that went and the words that came', () => {
    expect(line(diffText('Starts on Friday.', 'Starts on Monday.'))).to.equal('Starts on [-Friday-]{+Monday+}.');
  });

  it('shows a text that is only on one side as wholly added or removed', () => {
    expect(line(diffText('', 'New'))).to.equal('{+New+}');
    expect(line(diffText('Old', ''))).to.equal('[-Old-]');
  });

  it('gives back both texts whole, whatever changed', () => {
    const before = 'One two  three\nfour';
    const after = 'One 2 three\n\nfour five';
    const parts = diffText(before, after);
    expect(parts.filter((p) => p.kind !== 'added').map((p) => p.text).join('')).to.equal(before);
    expect(parts.filter((p) => p.kind !== 'removed').map((p) => p.text).join('')).to.equal(after);
  });

  it('compares a long text per paragraph, and still finds the one that changed', () => {
    const paragraph = 'All of this stayed exactly as it was. ';
    const many = Array.from({ length: 400 }, (_, i) => `${i} ${paragraph.repeat(2)}`);
    const changed = many.map((p, i) => (i === 200 ? 'This one is new.' : p));
    expect(many.join('\n').length).to.be.greaterThan(UMBRADESKTOP_COMPARE_WORD_LIMIT);
    const parts = diffText(many.join('\n'), changed.join('\n'));
    expect(parts.filter((p) => p.kind === 'added').map((p) => p.text.trim())).to.deep.equal(['This one is new.']);
    expect(parts.filter((p) => p.kind === 'removed').map((p) => p.text)).to.have.length(1);
  });

  it('stays quick on two long texts that have nothing in common', () => {
    const words = (seed: string) => Array.from({ length: 3000 }, (_, i) => `${seed}${i}`).join(' ');
    const started = performance.now();
    const parts = diffText(words('a'), words('b'));
    expect(performance.now() - started).to.be.lessThan(1000);
    expect(parts.filter((p) => p.kind !== 'added').map((p) => p.text).join('')).to.equal(words('a'));
  });
});

describe('plainText', () => {
  it('reads the text of a rich text, one line per paragraph', () => {
    expect(plainText('<h2>Title</h2><p>One <strong>two</strong></p><ul><li>a</li><li>b</li></ul>')).to.equal('Title\nOne two\na\nb');
  });

  it('breaks the line where the editor did', () => {
    expect(plainText('<p>One<br>two</p>')).to.equal('One\ntwo');
  });

  it('never runs what is stored', () => {
    const flag = window as unknown as { compareRan?: boolean };
    expect(plainText('<img src="x" onerror="window.compareRan = true"><script>window.compareRan = true</script><p>Safe</p>')).to.equal('Safe');
    expect(flag.compareRan).to.equal(undefined);
  });
});

describe('canonicalMarkup', () => {
  it('leaves out the empty paragraph the editor adds after a block', () => {
    const block = '<p>Text</p><umb-rte-block data-content-key="k"></umb-rte-block>';
    expect(canonicalMarkup(`${block}<p></p>`)).to.equal(canonicalMarkup(block));
    expect(canonicalMarkup(`${block}<p><br></p><p>&nbsp;</p>`)).to.equal(canonicalMarkup(block));
  });

  it('keeps an empty paragraph in the middle, which somebody did make', () => {
    expect(canonicalMarkup('<p>a</p><p></p><p>b</p>')).to.not.equal(canonicalMarkup('<p>a</p><p>b</p>'));
  });

  it('sees no difference in line breaks between tags or in the order of attributes', () => {
    expect(canonicalMarkup('<p>a</p>\n  <p>b</p>')).to.equal(canonicalMarkup('<p>a</p><p>b</p>'));
    expect(canonicalMarkup('<a href="/x" title="t">a</a>')).to.equal(canonicalMarkup('<a title="t" href="/x">a</a>'));
  });

  it('sees no difference in the key Umbraco 19 adds to a block from before', () => {
    const before = '<umb-rte-block data-content-key="k"></umb-rte-block>';
    expect(canonicalMarkup('<umb-rte-block data-key="k" data-content-key="k"></umb-rte-block>')).to.equal(canonicalMarkup(before));
    expect(canonicalMarkup('<umb-rte-block data-key="p" data-content-key="k"></umb-rte-block>')).to.not.equal(canonicalMarkup(before));
  });

  it('keeps the space between two words that each have their own markup', () => {
    expect(canonicalMarkup('<p><b>a</b> <i>b</i></p>')).to.not.equal(canonicalMarkup('<p><b>a</b><i>b</i></p>'));
  });
});

describe('diffRichText', () => {
  it('compares the words, not the markup', () => {
    const diff = diffRichText('<p>Old <strong>rich</strong> text</p>', '<p>New <strong>rich</strong> text</p>');
    expect(line(diff.parts)).to.equal('[-Old-]{+New+} rich text');
    expect(diff.markupOnly).to.equal(undefined);
  });

  it('says so when only the formatting changed', () => {
    const diff = diffRichText('<p>Same text</p>', '<p>Same <em>text</em></p>');
    expect(diff.markupOnly).to.equal('formatting');
  });

  it('says so when a link or a picture changed, which is more than formatting', () => {
    expect(diffRichText('<p><a href="/a">here</a></p>', '<p><a href="/b">here</a></p>').linksChanged).to.equal(true);
    expect(diffRichText('<p>x</p><img src="/a.png">', '<p>y</p><img src="/b.png">').linksChanged).to.equal(true);
    expect(diffRichText('<p>x</p>', '<p>y</p>').linksChanged).to.equal(false);
  });

  it('leaves an added or removed block to the list of blocks', () => {
    const diff = diffRichText('<p>x</p>', '<p>x</p><umb-rte-block data-content-key="k"></umb-rte-block><p></p>');
    expect(diff.markupOnly).to.equal(undefined);
  });

  it('says so when a block moved in the text', () => {
    const block = '<umb-rte-block data-content-key="k"></umb-rte-block>';
    expect(diffRichText(`<p>a</p>${block}<p>b</p>`, `<p>a</p><p>b</p>${block}`).markupOnly).to.equal('blocks');
  });

  it('says nothing when nothing differs', () => {
    const diff = diffRichText('<p>x</p>', '<p>x</p><p></p>');
    expect(diff.markupOnly).to.equal(undefined);
    expect(diff.linksChanged).to.equal(false);
    expect(diff.parts.every((p) => p.kind === 'same')).to.equal(true);
  });
});
