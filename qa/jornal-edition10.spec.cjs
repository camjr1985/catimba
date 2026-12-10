const {test,expect}=require('@playwright/test');
const expected=require('./jornal-expected.json');
test('verified edition updates the approved highlight on mobile and desktop without autoplay',async({page},info)=>{
 await page.route('**/*',async route=>{const url=new URL(route.request().url());if(url.pathname.endsWith('/jornal-expresso-data.json'))return route.fulfill({contentType:'application/json',body:JSON.stringify(expected)});if(url.hostname==='127.0.0.1'||url.hostname==='i.ytimg.com')return route.continue();if(url.hostname==='www.youtube-nocookie.com')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><p>Isolated player identity check; no playback.</p>'});return route.abort();});
 await page.goto('/');const section=page.locator('#jornal-expresso');await section.scrollIntoViewIfNeeded();
 await expect(section.locator('[data-jornal-expresso-headline]')).toHaveText(expected.video.title);
 await expect(section.locator('[data-jornal-expresso-youtube]')).toHaveAttribute('href',expected.video.watchUrl);
 await expect(section.locator('[data-jornal-expresso-poster]')).toHaveAttribute('src',expected.video.thumbnailUrl);
 await expect(section).toHaveAttribute('data-jornal-expresso-published-at',expected.video.publishedAt);
 if(expected.spotify){await expect(section.locator('[data-jornal-spotify-episode]')).toHaveAttribute('href',expected.spotify.episodeUrl);await expect(section.locator('[data-jornal-spotify-headline]')).toHaveText(expected.spotify.title);await expect(section.locator('[data-jornal-spotify-date]')).toHaveAttribute('datetime',expected.spotify.publishedAt);}
 await expect(section.locator('iframe')).toHaveCount(0);
 for(const width of [390,1280]){await page.setViewportSize({width,height:900});await section.scrollIntoViewIfNeeded();const poster=section.locator('[data-jornal-expresso-poster]');await expect.poll(()=>poster.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);expect(await section.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1&&el.getBoundingClientRect().left>=-1)).toBe(true);await section.screenshot({path:test.info().outputPath(info.project.name+'-'+width+'-edition10.png')});}
 await section.locator('[data-jornal-expresso-play]').click();await expect(section.locator('iframe')).toHaveAttribute('src','https://www.youtube-nocookie.com/embed/'+expected.video.id+'?rel=0');await section.locator('[data-jornal-expresso-close]').click();await expect(section.locator('iframe')).toHaveCount(0);await expect(section.locator('[data-jornal-expresso-play]')).toBeFocused();
});
