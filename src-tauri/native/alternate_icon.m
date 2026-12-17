#include <stdbool.h>
#import <UIKit/UIKit.h>

static bool og_night_index_available(void) {
    NSDictionary *icons = [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleIcons"];
    return UIApplication.sharedApplication.supportsAlternateIcons &&
        icons[@"CFBundleAlternateIcons"][@"NightIndex"] != nil;
}

int og_alternate_icon_status(void) {
    if (!og_night_index_available()) return -1;
    return [UIApplication.sharedApplication.alternateIconName isEqualToString:@"NightIndex"] ? 1 : 0;
}

void og_alternate_icon_select(bool alternate, void *context, void (*done)(void *, bool)) {
    UIApplication *app = UIApplication.sharedApplication;
    if (!og_night_index_available() || app.applicationState != UIApplicationStateActive) {
        done(context, false);
        return;
    }
    NSString *next = alternate ? @"NightIndex" : nil;
    if (app.alternateIconName == next || [app.alternateIconName isEqualToString:next]) {
        done(context, true);
        return;
    }
    [app setAlternateIconName:next completionHandler:^(NSError *error) {
        done(context, error == nil);
    }];
}
