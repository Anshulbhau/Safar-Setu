// MyReviewsScreen.js — User reviews management screen with clean modern light theme
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, FONTS, SPACING, RADIUS, SHADOWS } from '../../constants/theme';
import { getMyReviews, updateDriverReview, deleteDriverReview } from '../../services/supabaseService';
import { useAuth } from '../../context/AuthContext';
import GradientButton from '../../components/GradientButton';

const MyReviewsScreen = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [timeRefresher, setTimeRefresher] = useState(0);

  // Edit Modal State
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [selectedReview, setSelectedReview] = useState(null);
  const [editRating, setEditRating] = useState(5);
  const [editReviewText, setEditReviewText] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editTags, setEditTags] = useState({
    smoothDriving: false,
    rashDriving: false,
    suddenBraking: false,
    overspeeding: false,
    politeBehavior: false,
    cleanBus: false,
  });

  // Delete Modal State
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [reviewToDelete, setReviewToDelete] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  const BEHAVIOR_TAGS = [
    { key: 'smoothDriving', label: 'Smooth Driving', positive: true },
    { key: 'rashDriving', label: 'Rash Driving', positive: false },
    { key: 'suddenBraking', label: 'Sudden Braking', positive: false },
    { key: 'overspeeding', label: 'Overspeeding', positive: false },
    { key: 'politeBehavior', label: 'Polite Behavior', positive: true },
    { key: 'cleanBus', label: 'Clean Bus', positive: true },
  ];

  const fetchReviews = async () => {
    if (!user?.id) return;
    setIsLoading(true);
    const { reviews: data, error } = await getMyReviews(user.id);
    if (!error) {
      setReviews(data);
    } else {
      console.log('Error fetching my reviews:', error);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    fetchReviews();
  }, [user?.id]);

  // Dynamic seconds counter to update the remaining editable time live
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeRefresher((prev) => prev + 1);
    }, 10000); // refresh every 10 seconds is plenty
    return () => clearInterval(timer);
  }, []);

  const getEditableInfo = (createdAt) => {
    const createdTime = new Date(createdAt).getTime();
    const elapsedMs = Date.now() - createdTime;
    const twentyFourHoursMs = 24 * 60 * 60 * 1000;
    const remainingMs = twentyFourHoursMs - elapsedMs;

    if (remainingMs <= 0) {
      return {
        locked: true,
        text: 'Locked (24 hours passed)',
        color: '#6B7280',
      };
    }

    const remainingHours = Math.floor(remainingMs / (60 * 60 * 1000));
    const remainingMins = Math.floor((remainingMs % (60 * 60 * 1000)) / (60 * 1000));
    
    let timeText = '';
    if (remainingHours > 0) {
      timeText = `${remainingHours}h ${remainingMins}m remaining`;
    } else {
      timeText = `${remainingMins}m remaining`;
    }

    return {
      locked: false,
      text: `Editable for next ${timeText}`,
      color: '#0284C7', // Sky Blue
    };
  };

  const handleEditPress = (review) => {
    setSelectedReview(review);
    setEditRating(review.rating);
    setEditReviewText(review.review_text || '');
    setEditTags({
      smoothDriving: review.smooth_driving || false,
      rashDriving: review.rash_driving || false,
      suddenBraking: review.sudden_braking || false,
      overspeeding: review.overspeeding || false,
      politeBehavior: review.polite_behavior || false,
      cleanBus: review.clean_bus || false,
    });
    setEditModalVisible(true);
  };

  const toggleTag = (key) => {
    setEditTags((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSaveEdit = async () => {
    if (!selectedReview) return;
    setEditSaving(true);
    
    const reviewData = {
      rating: editRating,
      reviewText: editReviewText,
      ...editTags,
    };

    const { review, error } = await updateDriverReview(selectedReview.id, reviewData);
    setEditSaving(false);
    if (!error) {
      // Optimistic update of local review statistics
      setReviews((prev) =>
        prev.map((r) =>
          r.id === selectedReview.id
            ? {
                ...r,
                rating: editRating,
                review_text: editReviewText,
                smooth_driving: editTags.smoothDriving,
                rash_driving: editTags.rashDriving,
                sudden_braking: editTags.suddenBraking,
                overspeeding: editTags.overspeeding,
                polite_behavior: editTags.politeBehavior,
                clean_bus: editTags.cleanBus,
              }
            : r
        )
      );
      setEditModalVisible(false);
      Alert.alert('Success', 'Review updated successfully!');
    } else {
      Alert.alert('Error', error.message || 'Unable to update review.');
    }
  };

  const handleDeletePress = (review) => {
    setReviewToDelete(review);
    setDeleteConfirmVisible(true);
  };

  const confirmDelete = async () => {
    if (!reviewToDelete) return;
    setDeleteSaving(true);
    const { error } = await deleteDriverReview(reviewToDelete.id);
    setDeleteSaving(false);
    setDeleteConfirmVisible(false);
    
    if (!error) {
      setReviews((prev) => prev.filter((r) => r.id !== reviewToDelete.id));
      Alert.alert('Deleted', 'Review deleted successfully!');
    } else {
      Alert.alert('Error', error.message || 'Unable to delete review.');
    }
  };

  const renderRatingStars = (rating) => {
    const stars = [];
    for (let i = 1; i <= 5; i++) {
      stars.push(
        <Ionicons
          key={i}
          name={i <= rating ? 'star' : 'star-outline'}
          size={16}
          color={i <= rating ? '#F59E0B' : '#9CA3AF'}
          style={{ marginRight: 2 }}
        />
      );
    }
    return <View style={{ flexDirection: 'row' }}>{stars}</View>;
  };

  const getActiveTags = (review) => {
    const active = [];
    BEHAVIOR_TAGS.forEach((tag) => {
      const dbKey = tag.key.replace(/([A-Z])/g, '_$1').toLowerCase(); // convert camelCase to snake_case
      if (review[dbKey]) {
        active.push(tag);
      }
    });
    return active;
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={COLORS.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Reviews</Text>
        <View style={{ width: 44 }} />
      </View>

      {isLoading ? (
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color={COLORS.primaryLight} />
          <Text style={styles.loadingText}>Fetching your reviews...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
        >
          {reviews.length === 0 ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconBox}>
                <Ionicons name="star-half-outline" size={48} color={COLORS.textLight} />
              </View>
              <Text style={styles.emptyTitle}>No Reviews Yet</Text>
              <Text style={styles.emptyText}>
                You haven't reviewed any drivers. Rate your next trip from the Bus Detail screen!
              </Text>
            </View>
          ) : (
            reviews.map((review) => {
              const editInfo = getEditableInfo(review.created_at);
              const activeTags = getActiveTags(review);
              const formattedDate = new Date(review.created_at).toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              });

              return (
                <View key={review.id} style={styles.reviewCard}>
                  <View style={styles.cardHeader}>
                    <View>
                      <Text style={styles.driverName}>🧑 Driver: {review.driver?.name || 'Driver'}</Text>
                      <Text style={styles.busInfo}>
                        🚌 Bus {review.vehicle?.vehicle_number || 'N/A'} • Route {review.trip?.route?.route_name || 'N/A'}
                      </Text>
                    </View>
                    <Text style={styles.dateText}>{formattedDate}</Text>
                  </View>

                  <View style={styles.ratingRow}>
                    {renderRatingStars(review.rating)}
                    <View
                      style={[
                        styles.timerBadge,
                        {
                          backgroundColor: editInfo.locked ? '#F3F4F6' : '#E0F2FE',
                          borderColor: editInfo.locked ? '#E5E7EB' : '#BAE6FD',
                        },
                      ]}
                    >
                      <Ionicons
                        name={editInfo.locked ? 'lock-closed-outline' : 'hourglass-outline'}
                        size={12}
                        color={editInfo.locked ? '#6B7280' : '#0284C7'}
                      />
                      <Text style={[styles.timerText, { color: editInfo.locked ? '#6B7280' : '#0284C7' }]}>
                        {editInfo.text}
                      </Text>
                    </View>
                  </View>

                  {review.review_text ? (
                    <Text style={styles.reviewText}>"{review.review_text}"</Text>
                  ) : null}

                  {activeTags.length > 0 && (
                    <View style={styles.tagsContainer}>
                      {activeTags.map((tag) => (
                        <View
                          key={tag.key}
                          style={[
                            styles.tagChip,
                            {
                              borderColor: tag.positive ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                              backgroundColor: tag.positive ? '#ECFDF5' : '#FEF2F2',
                            },
                          ]}
                        >
                          <Text style={[styles.tagChipText, { color: tag.positive ? '#047857' : '#B91C1C' }]}>
                            {tag.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <View style={styles.cardActions}>
                    <TouchableOpacity
                      style={[styles.actionBtn, editInfo.locked && styles.disabledActionBtn]}
                      disabled={editInfo.locked}
                      onPress={() => handleEditPress(review)}
                    >
                      <Ionicons
                        name="create"
                        size={16}
                        color={editInfo.locked ? COLORS.textLight : COLORS.primaryLight}
                      />
                      <Text
                        style={[
                          styles.actionBtnText,
                          { color: editInfo.locked ? COLORS.textLight : COLORS.primaryLight },
                        ]}
                      >
                        Edit Review
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.actionBtn, editInfo.locked && styles.disabledActionBtn]}
                      disabled={editInfo.locked}
                      onPress={() => handleDeletePress(review)}
                    >
                      <Ionicons name="trash" size={16} color={editInfo.locked ? COLORS.textLight : COLORS.error} />
                      <Text
                        style={[
                          styles.actionBtnText,
                          { color: editInfo.locked ? COLORS.textLight : COLORS.error },
                        ]}
                      >
                        Delete
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Modern Edit Sheet Modal */}
      <Modal visible={editModalVisible} transparent animationType="slide" onRequestClose={() => setEditModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.editModal, { paddingBottom: Math.max(insets.bottom + SPACING.base, 32) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Review</Text>
              <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
              <Text style={styles.modalLabel}>Rating</Text>
              <View style={styles.modalRatingSelector}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity key={star} onPress={() => setEditRating(star)}>
                    <Ionicons
                      name={star <= editRating ? 'star' : 'star-outline'}
                      size={36}
                      color={star <= editRating ? '#F59E0B' : '#9CA3AF'}
                      style={{ marginHorizontal: 6 }}
                    />
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.modalLabel}>Behavior Tags (Multi-select)</Text>
              <View style={styles.pillsContainer}>
                {BEHAVIOR_TAGS.map((tag) => {
                  const isSelected = editTags[tag.key];
                  return (
                    <TouchableOpacity
                      key={tag.key}
                      style={[
                        styles.pill,
                        {
                          borderColor: isSelected
                            ? tag.positive ? '#047857' : '#B91C1C'
                            : COLORS.border,
                          backgroundColor: isSelected
                            ? tag.positive ? '#ECFDF5' : '#FEF2F2'
                            : COLORS.background,
                        },
                      ]}
                      onPress={() => toggleTag(tag.key)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          {
                            color: isSelected
                              ? tag.positive ? '#047857' : '#B91C1C'
                              : COLORS.textSecondary,
                          },
                        ]}
                      >
                        {tag.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.modalLabel}>Optional Comment</Text>
              <TextInput
                style={styles.modalInput}
                multiline
                numberOfLines={4}
                value={editReviewText}
                onChangeText={setEditReviewText}
                placeholder="Share your driving experience..."
                placeholderTextColor="#6B7280"
              />

              <GradientButton
                title="Save Changes"
                onPress={handleSaveEdit}
                loading={editSaving}
                size="lg"
                style={{ marginTop: SPACING.lg }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal visible={deleteConfirmVisible} transparent animationType="fade" onRequestClose={() => setDeleteConfirmVisible(false)}>
        <View style={styles.confirmOverlay}>
          <View style={styles.confirmBox}>
            <View style={styles.deleteIconBg}>
              <Ionicons name="trash-outline" size={32} color={COLORS.error} />
            </View>
            <Text style={styles.confirmTitle}>Delete Review?</Text>
            <Text style={styles.confirmText}>
              Are you sure you want to delete this review? This action cannot be undone.
            </Text>
            <View style={styles.confirmActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                disabled={deleteSaving}
                onPress={() => setDeleteConfirmVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtn}
                disabled={deleteSaving}
                onPress={confirmDelete}
              >
                {deleteSaving ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.deleteBtnText}>Delete</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: FONTS.sizes.lg, color: COLORS.text, fontWeight: '800' },
  loaderContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: COLORS.textSecondary, fontSize: FONTS.sizes.sm, marginTop: SPACING.md },
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.base },
  
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 100,
    paddingHorizontal: SPACING.xl,
  },
  emptyIconBox: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  emptyTitle: {
    fontSize: FONTS.sizes.lg,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: SPACING.sm,
  },
  emptyText: {
    fontSize: FONTS.sizes.sm,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },

  reviewCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADIUS.xl,
    padding: SPACING.base,
    marginBottom: SPACING.md,
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.sm,
  },
  driverName: { color: COLORS.text, fontSize: FONTS.sizes.md, fontWeight: '700' },
  busInfo: { color: COLORS.textSecondary, fontSize: FONTS.sizes.xs, marginTop: 2 },
  dateText: { color: COLORS.textLight, fontSize: FONTS.sizes.xs },
  
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
  },
  timerText: { fontSize: 10, fontWeight: '700' },
  
  reviewText: {
    color: COLORS.textSecondary,
    fontSize: FONTS.sizes.sm,
    fontStyle: 'italic',
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  tagChip: {
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  tagChipText: { fontSize: 10, fontWeight: '700' },
  
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  disabledActionBtn: {
    opacity: 0.35,
  },
  actionBtnText: { fontSize: FONTS.sizes.sm, fontWeight: '700' },

  // Edit Modal Styling
  modalOverlay: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'flex-end',
  },
  editModal: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: SPACING.xl,
    paddingBottom: 40,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  modalTitle: { fontSize: FONTS.sizes.lg, fontWeight: '800', color: COLORS.text },
  modalLabel: { color: COLORS.text, fontSize: FONTS.sizes.sm, fontWeight: '700', marginTop: SPACING.md, marginBottom: SPACING.sm },
  modalRatingSelector: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingVertical: SPACING.md,
  },
  pillsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: SPACING.md,
  },
  pill: {
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillText: { fontSize: FONTS.sizes.xs, fontWeight: '700' },
  modalInput: {
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    color: COLORS.text,
    fontSize: FONTS.sizes.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    textAlignVertical: 'top',
  },

  // Confirm Modal Styling
  confirmOverlay: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBox: {
    width: '85%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.md,
  },
  deleteIconBg: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  confirmTitle: { fontSize: FONTS.sizes.lg, fontWeight: '800', color: COLORS.text, marginBottom: SPACING.sm },
  confirmText: { fontSize: FONTS.sizes.sm, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 18, marginBottom: SPACING.lg },
  confirmActions: { flexDirection: 'row', gap: SPACING.base, width: '100%' },
  cancelBtn: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtnText: { color: COLORS.textSecondary, fontWeight: '700', fontSize: FONTS.sizes.sm },
  deleteBtn: {
    flex: 1,
    backgroundColor: COLORS.error,
    borderRadius: RADIUS.lg,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteBtnText: { color: COLORS.white, fontWeight: '800', fontSize: FONTS.sizes.sm },
});

export default MyReviewsScreen;
