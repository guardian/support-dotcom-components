import type { BannerTest } from '../../shared/types';
import type { NewslettersByIdentityName } from './newsletters';
import { getNewsletterForTest, isNewsletterBannerTest } from './newsletters';

export const matchNewsletterTargeting = (
    test: Pick<BannerTest, 'name' | 'newsletterBannerData'>,
    newsletters: NewslettersByIdentityName,
): boolean => {
    if (!isNewsletterBannerTest(test)) {
        return true;
    }

    const newsletter = getNewsletterForTest(test, newsletters);
    if (!newsletter) {
        return false;
    }
    return true;
};
