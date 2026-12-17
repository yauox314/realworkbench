---
id: governance-and-daos
title: Governance, Polls & DAO Voting
version: 1.0.0
layer: auto
priority: 82
chains: onyx-1, gno-0.9
axis: domain
tags: dao, governance, voting, poll, proposal, quorum
requires: interrealm-security
excludes: dex-amm, stablecoin-vault
summary: Proposals, block-height deadlines, duplicate-vote guards, quorum checks, and live SVG vote bars.
triggers: vote, voting, poll, ballot, dao, proposal, quorum, election, council, committee, member, governance, grant, decision, survey, 투표, 설문, 제안, 거버넌스
---
# Governance, Polls, and DAO Voting (Gno 0.9 / Onyx)

## 1. Proposal & Ballot Data Model
Use deterministic structs + slices for ordered listing and a composite map key (`proposalID + ":" + voter.String()`) to prevent double-voting cleanly:
```go
type Proposal struct {
    ID          int
    Title       string
    Description string
    Proposer    address
    YesVotes    int
    NoVotes     int
    Quorum      int
    EndHeight   int64
    Executed    bool
}

var (
    proposals []Proposal
    voted     = make(map[string]bool)
)
```

## 2. Fair Voting & Execution Guards
- Validate title length (3..120 chars), duration in blocks (`durationBlocks > 0`), and quorum (`quorum >= 1`).
- In `Vote(cur realm, proposalID int, approve bool)`:
  - `runtime.AssertOriginCall()`
  - Check proposal bounds (`proposalID >= 1 && proposalID <= len(proposals)`).
  - Enforce active voting window: `if runtime.ChainHeight() > p.EndHeight { panic("voting window has closed") }`.
  - Enforce 1-address-1-vote: `key := strconv.Itoa(proposalID) + ":" + caller.String()`. If `voted[key]`, `panic("address has already voted")`.
  - Record `voted[key] = true` and increment `YesVotes` or `NoVotes`.
- In `FinalizeProposal(cur realm, proposalID int)`:
  - Require `!p.Executed`, quorum met (`p.YesVotes + p.NoVotes >= p.Quorum`), and majority (`p.YesVotes > p.NoVotes`).
  - Mark `p.Executed = true` BEFORE any coin transfer or downstream action.

## 3. Visual Vote Bars (`Render()`)
- Compute integer percentages safely (`if total > 0 { yesPct = (p.YesVotes * 100) / total }`).
- Render a CSP-safe base64 SVG horizontal progress bar showing Yes vs. No split alongside `[Vote Yes](?help&__func=Vote)` / `[Vote No](?help&__func=Vote)` links.

## 4. Multi-Voter Testing Checklist
- Test distinct voters (`alice`, `bob`, `carol`) via `testing.SetRealm(testing.NewUserRealm(voter))` before each `Vote(cross(cur), ...)`.
- Include an adversarial `revive(...)` test verifying a second vote by the same address panics.
- If testing deadlines, verify votes succeed while active (and note block height can be advanced in tests via `testing.SkipHeights(n)` when needed).
