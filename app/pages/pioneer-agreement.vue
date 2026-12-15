<template>
  <LegalPage title="Pioneer Partner agreement" date="15 December 2026" draft fallback="/terms">
    <p class="kd-legal__lead">
      This agreement sets out the rules of the KapéDoko Pioneer Partner program between you, the
      verified owner of a café on KapéDoko, and [Company name] (“KapéDoko”, “we”, “us”). It adds
      to the <NuxtLink to="/terms">Terms of Service</NuxtLink>, which still apply. If the two
      disagree on something about the program, this agreement wins.
    </p>

    <section aria-labelledby="pioneer-what">
      <h2 id="pioneer-what">What the program is</h2>
      <p>
        Pioneer Partners are early cafés that help us shape KapéDoko during the beta. In return,
        their café gets Pro plan features without charge for a limited period. KapéDoko sets that
        period when it enrolls the café, and the owner desk shows the date it ends.
      </p>
    </section>

    <section aria-labelledby="pioneer-eligibility">
      <h2 id="pioneer-eligibility">Who can join</h2>
      <ul>
        <li>The program is open to the first 50 cafés enrolled across the whole KapéDoko listing, not per city.</li>
        <li>The café must be approved on KapéDoko and you must be its verified owner.</li>
        <li>One slot per owner account. If you manage several cafés, only one of them can be a Pioneer Partner.</li>
        <li>National chains are not eligible. KapéDoko decides whether a café counts as a national chain.</li>
        <li>Joining is by invitation or approval from KapéDoko. Meeting the rules above does not guarantee a slot.</li>
      </ul>
    </section>

    <section aria-labelledby="pioneer-perks">
      <h2 id="pioneer-perks">What you get</h2>
      <ul>
        <li><strong>Pro features without charge</strong> for the Pioneer period, with the same features and limits as the Pro plan at the time.</li>
        <li><strong>The Pro pin</strong> on the map while the Pioneer period lasts. This is the plan pin, not a Partner or Sponsored placement.</li>
        <li><strong>Early access to digital stamp cards</strong> and other new owner tools as we release them, where we offer it.</li>
        <li><strong>A locked-in discount</strong> on a paid plan after the Pioneer period, where KapéDoko offers one when you enroll. Any discount, and how long it lasts, is shown to you in writing. If none is shown, none applies.</li>
      </ul>
      <p>
        No money is charged during the Pioneer period. Pioneer status does not make you an agent,
        employee, or business partner of KapéDoko, and “Pioneer Partner” is a program name only.
      </p>
    </section>

    <section aria-labelledby="pioneer-ask">
      <h2 id="pioneer-ask">What we ask of you</h2>
      <ul>
        <li>Keep your listing accurate and current, including hours, contact details and photos.</li>
        <li>Honour the rewards on any stamp card you run, and treat customers fairly at the counter.</li>
        <li>Follow the Terms of Service, including the rules on reviews, stamp cards and customer data.</li>
        <li>We may ask for feedback on the app. Giving feedback is welcome but not required.</li>
        <li>We may name your café as a Pioneer Partner in the app and in KapéDoko promotion. Tell us at [Contact email] if you do not want that.</li>
      </ul>
    </section>

    <section aria-labelledby="pioneer-end">
      <h2 id="pioneer-end">When the Pioneer period ends</h2>
      <ul>
        <li>The café moves to the Starter plan after a grace period of at least 7 days, unless you choose a paid plan before then.</li>
        <li>During the grace period you choose which stamp cards stay active within the Starter limit. If you do not choose, we keep the most recently created cards and pause the rest.</li>
        <li>Customers keep their stamps and earned rewards. Paused cards come back if the café upgrades.</li>
        <li>Nothing is charged automatically when the period ends. A paid plan only starts if you agree to its price and terms.</li>
      </ul>
    </section>

    <section aria-labelledby="pioneer-forfeit">
      <h2 id="pioneer-forfeit">Forfeiting or losing a slot</h2>
      <p>A Pioneer slot ends early if:</p>
      <ul>
        <li>You give it up. Tell us at [Contact email].</li>
        <li>You stop being the verified owner of the café, for example after a transfer or a mistaken claim. The slot does not pass to the new owner.</li>
        <li>The café closes, is removed from KapéDoko, or turns out to be a national chain.</li>
        <li>You break this agreement or the Terms of Service, for example with fake reviews, fake stamps, or misuse of customer data. In that case KapéDoko may revoke the slot.</li>
      </ul>
      <p>
        When a slot ends early, the same grace period and downgrade rules apply as when the period
        ends, unless the slot was revoked for a serious breach. A forfeited or revoked slot may be
        offered to another café.
      </p>
    </section>

    <section aria-labelledby="pioneer-changes">
      <h2 id="pioneer-changes">Changes to the program</h2>
      <p>
        KapéDoko may change the program, its perks, or the number of slots, or end the program. If a
        change shortens your Pioneer period or removes a perk you already have, we will tell you in
        the app or by email at least [notice period] before it takes effect, except where we must
        act sooner for legal, security or safety reasons.
      </p>
    </section>

    <section aria-labelledby="pioneer-law">
      <h2 id="pioneer-law">Governing law and contact</h2>
      <p>
        This agreement is governed by the laws of the Republic of the Philippines, the same as the
        Terms of Service. Questions about the program: [Company name], [registered address],
        [Contact email].
      </p>
    </section>
  </LegalPage>
</template>

<script lang="ts" setup>
import LegalPage from '~/components/legal/LegalPage.vue'

useHead({
  title: 'Pioneer Partner agreement',
})
</script>
