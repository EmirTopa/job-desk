import test from 'node:test'
import assert from 'node:assert/strict'
import { companyJob, discovery, normalize } from '../feeds.js'
import { assess, listingKey } from '../web/match.js'
const row = {
  title: 'Senior front-end developer',
  companyName: 'Example Studio',
  pubDate: 1760000000,
  applicationLink: 'https://himalayas.app/jobs/example?utm_source=api',
  description: '<b>React</b> &amp; TypeScript',
  locationRestrictions: ['Canada'],
  employmentType: 'Full Time',
  currency: 'USD',
  minSalary: 80000,
  maxSalary: 120000,
}
const job = normalize(row, 'Himalayas')
const profile = {
  roles: 'Frontend Engineer',
  skills: 'React,TypeScript',
  seniority: 'Senior',
  work: ['Remote'],
  contracts: ['Full-time'],
  regions: 'Canada',
  minimum: '60000',
  currency: 'EUR',
  period: 'year',
  basis: 'Gross',
}
test('ranking explains fit, exclusions, unknown pay and region', () => {
  const rates = { USD: 1.1, EUR: 1 }
  assert.equal(assess(job, profile, rates).score, 100)
  const other = assess(
    { ...job, r: 'Sales Manager', place: 'Japan', description: '', comp: null },
    profile,
    rates,
  )
  assert.ok(other.score < 60)
  assert.ok(other.checks.includes('Pay unknown'))
  assert.ok(other.checks.includes('Check location'))
  assert.ok(
    assess(job, { ...profile, basis: 'Net' }, rates).checks.includes(
      'Check pay basis',
    ),
  )
  assert.deepEqual(
    assess(job, { avoid: 'Example Studio, games' }, rates).exclusions,
    ['Example Studio'],
  )
  assert.equal(assess(job, {}, rates).score, null)
  assert.equal(
    assess(
      { ...job, r: 'Product Manager' },
      { roles: 'Product Designer' },
      rates,
    ).score,
    0,
  )
  assert.ok(
    assess(
      job,
      { ...profile, minimum: '12500', period: 'month' },
      rates,
    ).miss.includes('Below pay target'),
  )
})
test('invalid links and expired rows are dropped, tracking query variants share a key', () => {
  assert.equal(
    normalize({ ...row, expiryDate: 1720000000 }, 'Himalayas'),
    undefined,
  )
  assert.equal(
    normalize(
      { ...row, applicationLink: 'https://himalayas.app.example.org' },
      'Himalayas',
    ),
    undefined,
  )
  assert.equal(
    listingKey(job.url),
    listingKey('https://himalayas.app/jobs/example/'),
  )
  assert.equal(job.description, 'React & TypeScript')
})
test('source failures are isolated, queries encoded and feed requests cached', async () => {
  const calls = []
  const load = discovery(async (url) => {
    calls.push(url)
    if (url.includes('arbeitnow')) throw Error('offline')
    return { jobs: [row] }
  })
  const first = await load()
  assert.equal(first.jobs.length, 1)
  assert.ok(first.sources[1].failed)
  await load()
  assert.equal(calls.filter((x) => x.includes('himalayas')).length, 1)
  await load('C++ & SQL')
  assert.equal(
    calls.at(-1),
    'https://himalayas.app/jobs/api/search?q=C%2B%2B%20%26%20SQL',
  )
})

test('employer boards use fixed hosts, isolate failures, omit unlisted roles and never receive keywords', async () => {
  const urls = []
  const load = discovery(async (url) => {
    urls.push(url)
    if (url.includes('boards-api.'))
      return {
        jobs: [
          {
            id: 123,
            title: 'Developer',
            content: '&lt;p&gt;Design&lt;/p&gt;',
            location: { name: 'Remote' },
          },
        ],
      }
    if (url.includes('api.ashbyhq'))
      return {
        jobs: [
          {
            title: 'A',
            jobUrl: 'https://jobs.ashbyhq.com/demo/1',
            isListed: false,
          },
          { title: 'B', jobUrl: 'https://invalid.example/2' },
        ],
      }
    if (url.includes('api.lever.co'))
      return [
        {
          text: 'Lead',
          hostedUrl: 'https://jobs.lever.co/demo/3',
          categories: { location: 'London' },
        },
      ]
    if (url.includes('arbeitnow'))
      return { data: [{}], links: { next: 'https://invalid.example/redirect' } }
    return { jobs: [] }
  })
  const boards = ['Greenhouse', 'Ashby', 'Lever', 'Unknown'].map(
    (provider) => ({ company: 'Demo', slug: 'demo', provider }),
  )
  const feed = await load('', boards)
  assert.equal(feed.jobs.length, 2)
  assert.equal(feed.jobs[0].description, 'Design')
  assert.equal(feed.jobs[1].place, 'London')
  assert.equal(feed.sources.at(-1).failed, true)
  assert.equal(urls.filter((u) => u.includes('arbeitnow')).length, 3)
  assert.ok(!urls.some((u) => u.includes('invalid.example')))
  urls.length = 0
  await load('design', boards)
  assert.equal(urls.length, 1)
  assert.ok(urls[0].startsWith('https://himalayas.app/'))
})

test('additional feeds map public links, suppress invalid URLs and reuse the Remotive cache', async () => {
  const calls = [],
    now = new Date().toISOString()
  let cache
  const disk = {
    cached: () => cache,
    cache: (_, v) => {
      cache = v
    },
  }
  const get = async (u) => {
    calls.push(u)
    if (u.includes('jobicy.com'))
      return {
        jobs: [
          {
            url: 'https://jobicy.com/jobs/test',
            jobTitle: 'Editor',
            companyName: 'Studio',
            pubDate: now,
          },
        ],
      }
    if (u.includes('remoteok.com'))
      return [
        { legal: 'Example' },
        {
          url: 'https://remoteok.com/remote-jobs/test',
          company: 'Studio',
          position: 'Editor',
          date: now,
        },
      ]
    if (u.includes('remotive.com'))
      return {
        jobs: [
          {
            url: 'https://remotive.com/remote-jobs/test',
            company_name: 'Studio',
            title: 'Editor',
            publication_date: now,
          },
          {
            url: 'https://fake.example/other',
            company_name: 'Studio',
            title: 'Other',
            publication_date: now,
          },
        ],
      }
    return {
      content: [
        {
          id: '123',
          name: 'Editor',
          location: { city: 'Berlin', hybrid: true },
        },
      ],
      totalFound: 3,
    }
  }
  const feed = await discovery(get, disk)(
    '',
    [{ provider: 'SmartRecruiters', slug: 'demo', company: 'Studio' }],
    ['Jobicy', 'Remote OK', 'Remotive'],
  )
  assert.deepEqual(
    feed.jobs.map((j) => j.source),
    ['Jobicy', 'Remote OK', 'Remotive', 'SmartRecruiters'],
  )
  assert.equal(feed.jobs[3].url, 'https://jobs.smartrecruiters.com/demo/123')
  assert.equal(feed.sources[3].partial, true)
  assert.equal(feed.jobs[3].mode, 'Hybrid')
  await discovery(get, disk)('', [], ['Remotive'])
  assert.equal(calls.length, 4)
})

test('only match employer-supplied forms on the same board and vacancy', () => {
  for (const [provider, domain, suffix] of [
    ['Lever', 'jobs.lever.co', 'apply'],
    ['Ashby', 'jobs.ashbyhq.com', 'application'],
  ]) {
    const url = 'https://' + domain + '/demo/123'
    const board = { provider, slug: 'demo', company: 'Demo' }
    const job = (applyUrl) =>
      companyJob(
        {
          title: 'Designer',
          text: 'Designer',
          hostedUrl: url,
          jobUrl: url,
          applyUrl,
        },
        board,
      )
    assert.equal(
      job(url + '/' + suffix + '?utm_source=feed').apply,
      url + '/' + suffix,
    )
    for (const invalid of [
      undefined,
      url + '/other',
      url.replace('123', '999') + '/' + suffix,
      'https://other.example.org/demo/123/' + suffix,
    ]) {
      assert.equal(job(invalid).apply, '')
      assert.equal(job(invalid).url, url)
    }
  }
})
