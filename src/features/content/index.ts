/** Site settings, content blocks, restaurant profile, locations/hours/special dates/service periods, team/timeline — dashboard/content.
 *  Press/Privacy/Terms admin content slots: ./content-slots.ts (+ editor + hook). */
export {};
export {
  createContentBlock, createFaq, createGalleryItem, createPressItem, createTeamMember,
  createTimelineItem, deleteContentBlock, deleteFaq, deleteGalleryItem, deletePressItem,
  deleteTeamMember, deleteTimelineItem, fetchContactMessage, fetchContactMessages,
  fetchContentBlocks, fetchFaqs, fetchGallery, fetchNewsletter, fetchPressItems, fetchTeam,
  fetchTimeline, findBlock, updateContactMessageStatus, updateContentBlock, updateFaq,
  updateGalleryItem, updatePressItem, updateTeamMember, updateTimelineItem, upsertContentBlock,
} from "@/features/admin/api";
