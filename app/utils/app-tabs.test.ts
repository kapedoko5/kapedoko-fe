import { describe, expect, test } from 'bun:test'
import {
  activeAppTab,
  isAppShellPath,
  isAppTabRoute,
  isForeignSurface,
  isLandingPath,
  isOnboardingPath,
  tabBarModeForPath,
  isSameAppPath,
  isVisibleIonPageClass,
  normalizeAppPath,
  pathFromHref,
  resolveAppPath,
  isActiveForeignSurface,
  resolveTabBarVisible,
  shouldShowAppNav,
  shouldShowAppTabs,
} from './app-tabs'

describe('app tab paths', () => {
  test('does not treat profile as already being home', () => {
    expect(isSameAppPath('/app/profile', '/app')).toBe(false)
    expect(isSameAppPath('/app', '/app')).toBe(true)
    expect(isSameAppPath('/app/', '/app')).toBe(true)
    expect(isSameAppPath('/app/profile?tab=1', '/app/profile')).toBe(true)
  })

  test('reads the active tab without matching /app as a prefix of every page', () => {
    expect(activeAppTab('/app')).toBe('home')
    expect(activeAppTab('/app/')).toBe('home')
    expect(activeAppTab('/app/profile')).toBe('profile')
    expect(activeAppTab('/app/favorites')).toBe('saved')
    expect(activeAppTab('/app/map')).toBe('map')
    expect(activeAppTab('/app/cafes/abc')).toBe('home')
    expect(normalizeAppPath('/app/profile/')).toBe('/app/profile')
  })

  test('hides the shell tab bar on the marketing landing', () => {
    expect(isLandingPath('/')).toBe(true)
    expect(isLandingPath('/app')).toBe(false)
    expect(tabBarModeForPath('/')).toBe('hide')
    expect(shouldShowAppTabs('/')).toBe(false)
    expect(shouldShowAppNav('/', 'compact')).toBe(false)
    expect(shouldShowAppNav('/', 'expanded')).toBe(false)
  })

  test('shows the shell tab bar only on home, saved, and profile', () => {
    expect(isAppTabRoute('/app')).toBe(true)
    expect(isAppTabRoute('/app/favorites')).toBe(true)
    expect(isAppTabRoute('/app/profile')).toBe(true)
    expect(isAppTabRoute('/app/map')).toBe(false)
    expect(isAppTabRoute('/app/search')).toBe(false)
    expect(isAppTabRoute('/app/cafes/abc')).toBe(false)
    expect(isAppTabRoute('/app/cafes/abc/review')).toBe(false)
    expect(isAppTabRoute('/app/cafes/abc/check-in')).toBe(false)
    expect(isAppTabRoute('/app/cafes/abc/claim')).toBe(false)
    expect(isAppTabRoute('/app/onboarding')).toBe(false)
    expect(isAppTabRoute('/login')).toBe(false)
    expect(isAppTabRoute('/admin')).toBe(false)
    expect(isAppTabRoute('/admin/cafes')).toBe(false)
    expect(isAppTabRoute('/admin/audits/new')).toBe(false)
    expect(shouldShowAppTabs('/app/map')).toBe(false)
    expect(shouldShowAppTabs('/app/search')).toBe(false)
    expect(shouldShowAppTabs('/app/cafes/abc')).toBe(false)
    expect(shouldShowAppTabs('/app/cafes/abc/review')).toBe(false)
    expect(shouldShowAppTabs('/app/cafes/abc/check-in')).toBe(false)
    expect(shouldShowAppTabs('/app/cafes/abc/claim')).toBe(false)
  })

  test('shows a floating bottom bar on wide layouts for map, search, and cafe pages', () => {
    expect(shouldShowAppNav('/app/map', 'compact')).toBe(false)
    expect(shouldShowAppNav('/app/search', 'compact')).toBe(false)
    expect(shouldShowAppNav('/app/cafes/abc', 'compact')).toBe(false)
    expect(shouldShowAppNav('/app/map', 'medium')).toBe(true)
    expect(shouldShowAppNav('/app/search', 'expanded')).toBe(true)
    expect(shouldShowAppNav('/app/cafes/abc/review', 'medium')).toBe(true)
    expect(shouldShowAppNav('/app/onboarding', 'expanded')).toBe(false)
    expect(shouldShowAppNav('/admin', 'expanded')).toBe(false)
    expect(shouldShowAppNav('/login', 'medium')).toBe(false)
    expect(shouldShowAppNav('/app/profile', 'expanded', '/admin')).toBe(false)
    expect(shouldShowAppNav('/', 'expanded', '/app')).toBe(true)
    expect(shouldShowAppNav('/', 'medium', '/app/map')).toBe(true)
    expect(shouldShowAppNav('/', 'expanded', '/app/onboarding')).toBe(false)
    expect(isAppShellPath('/app/map')).toBe(true)
    expect(isAppShellPath('/app/onboarding')).toBe(false)
  })

  test('reads Ionic hash paths from the browser location', () => {
    expect(pathFromHref('/#/admin')).toBe('/admin')
    expect(pathFromHref('/app/profile#/admin')).toBe('/admin')
    expect(pathFromHref('/app/profile#/admin/cafes')).toBe('/admin/cafes')
    expect(pathFromHref('http://localhost:3000/#/admin')).toBe('/admin')
    expect(pathFromHref('/app/profile')).toBe('/app/profile')
    expect(isForeignSurface('/admin/cafes')).toBe(true)
    expect(isForeignSurface('/#/admin')).toBe(true)
    expect(isForeignSurface('/confirm')).toBe(true)
    expect(isForeignSurface('/confirm/path-token')).toBe(true)
    expect(isForeignSurface('/reset-password')).toBe(true)
    expect(isForeignSurface('/reset-password/reset-token')).toBe(true)
    expect(isForeignSurface('/utils/brand-book')).toBe(true)
    expect(isForeignSurface('/privacy')).toBe(true)
    expect(isForeignSurface('/terms')).toBe(true)
    expect(isForeignSurface('/pioneer-agreement')).toBe(true)
    expect(isForeignSurface('/terms-and-more')).toBe(false)
    expect(isForeignSurface('/utils/generate-components')).toBe(true)
    expect(isForeignSurface('/app/profile')).toBe(false)
  })

  test('hides the app tab bar on admin even if Profile is still in the stack', () => {
    expect(shouldShowAppTabs('/admin')).toBe(false)
    expect(shouldShowAppTabs('/admin/cafes', '/app/profile')).toBe(false)
    expect(shouldShowAppTabs('/app/profile', '/admin')).toBe(false)
    expect(shouldShowAppTabs('/app/profile', '/#/admin')).toBe(false)
    expect(shouldShowAppTabs('/app/profile', '/app/profile#/admin')).toBe(false)
    expect(shouldShowAppTabs('/app/profile', '/app/map')).toBe(true)
    expect(shouldShowAppTabs('/app', '/app')).toBe(true)
  })

  test('hides the app tab bar on onboarding even if Home is still in the stack', () => {
    expect(isOnboardingPath('/app/onboarding')).toBe(true)
    expect(isOnboardingPath('/#/app/onboarding')).toBe(true)
    expect(shouldShowAppTabs('/app/onboarding')).toBe(false)
    expect(shouldShowAppTabs('/app/onboarding', '/app')).toBe(false)
  })

  test('shows the app tab bar on Home when the home page has entered', () => {
    expect(resolveTabBarVisible({
      pageMode: 'show',
      pageStamp: 1,
      routeMode: 'hide',
      routeStamp: 1,
      foreign: false,
    })).toBe(true)
  })

  test('hides the app tab bar as soon as a tab-free page enters, even if the route is still Home', () => {
    expect(resolveTabBarVisible({
      pageMode: 'hide',
      pageStamp: 2,
      routeMode: 'show',
      routeStamp: 1,
      foreign: false,
    })).toBe(false)
    expect(shouldShowAppTabs('/app/cafes/abc')).toBe(false)
    expect(shouldShowAppTabs('/app/map')).toBe(false)
    expect(shouldShowAppTabs('/app/search')).toBe(false)
  })

  test('shows the app tab bar again as soon as the route returns to Home', () => {
    expect(resolveTabBarVisible({
      pageMode: 'hide',
      pageStamp: 2,
      routeMode: 'show',
      routeStamp: 3,
      foreign: false,
    })).toBe(true)
  })

  test('shows the app tab bar when Home is current even if a leftover admin URL is still set', () => {
    expect(isActiveForeignSurface('/app', '/admin')).toBe(false)
    expect(isActiveForeignSurface('/app/profile', '/#/admin')).toBe(false)
    expect(isActiveForeignSurface('/admin', '/app/profile')).toBe(true)
    expect(isActiveForeignSurface('/app/profile', '/#/admin/cafes')).toBe(false)
    expect(resolveTabBarVisible({
      pageMode: 'hide',
      pageStamp: 2,
      routeMode: 'show',
      routeStamp: 3,
      foreign: true,
    })).toBe(true)
  })

  test('keeps the tab bar hidden on admin when the route has not returned to a tab', () => {
    expect(isActiveForeignSurface('/admin/cafes', '/app/profile')).toBe(true)
    expect(resolveTabBarVisible({
      pageMode: 'show',
      pageStamp: 2,
      routeMode: 'hide',
      routeStamp: 3,
      foreign: true,
    })).toBe(false)
  })

  test('keeps the tab bar hidden when onboarding is the page on screen', () => {
    expect(resolveTabBarVisible({
      pageMode: 'hide',
      pageStamp: 2,
      routeMode: 'show',
      routeStamp: 1,
      foreign: false,
    })).toBe(false)
  })

  test('treats hidden Ionic pages as not the visible admin surface', () => {
    expect(isVisibleIonPageClass('ion-page')).toBe(true)
    expect(isVisibleIonPageClass('ion-page ion-page-hidden')).toBe(false)
    expect(isVisibleIonPageClass('ion-page ion-page-invisible')).toBe(false)
  })

  test('prefers the browser path when Vue and Ionic disagree', () => {
    expect(resolveAppPath('/app/map', '/app/profile')).toBe('/app/profile')
    expect(resolveAppPath('/app/profile', '/app/profile')).toBe('/app/profile')
    expect(resolveAppPath('/app/profile', '')).toBe('/app/profile')
    expect(resolveAppPath('/app/profile', '/#/admin')).toBe('/admin')
  })
})
